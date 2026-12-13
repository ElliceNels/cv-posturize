/** App page: start camera, record baseline & threshold, show posture as it changes. */

import * as audio from "./audio";
import { openCamera } from "./camera";
import { BASELINE_DURATION_MS, LEAD_IN_MS, RECORDING_TICK_MS, THRESHOLD_DURATION_MS } from "./config";
import { cameraPageUrl, receiveStream } from "./phone/receive";
import type { Baseline, CalibrationKind, Sample, Threshold } from "./posture";
import { classifyPosture, computeBaseline, computeThreshold } from "./posture";
import { PostureReminder } from "./reminder";
import * as serverCopy from "./server-copy";
import { StatusHold } from "./status-hold";
import { loadPoseModel, startTracking, stopTracking } from "./tracker";
import * as ui from "./ui";
import "./styles.css";

let camera: ui.CameraState = "idle";
let baseline: Baseline | null = null;
let threshold: Threshold | null = null;
let recording: { kind: CalibrationKind; samples: Sample[]; startsAt: number; timerId: number } | null = null;

const statusHold = new StatusHold();
const reminder = new PostureReminder();

// Kept across reloads (paired phone reconnects by itself).
sessionStorage.pairingId ??= crypto.randomUUID();
const pairingId: string = sessionStorage.pairingId;

// When a phone scans QR code, its camera replaces this device's.
const phone = receiveStream(
    pairingId,
    (stream) => startCamera(stream, "phone"),
    () => stopCamera(),
    ui.showWeakLink,
);

const render = () => ui.render({ camera, recording: recording !== null, baseline, threshold });

/** @param sample `null` when tracking is lost. */
function onSample(sample: Sample | null): void {
    ui.drawTracking(sample?.points ?? null);

    // While recording new baseline, judge posture on its own (as with no baseline).
    const comparedWith = recording?.kind === "baseline" ? null : baseline;
    const status = statusHold.update(classifyPosture(sample, comparedWith, threshold, statusHold.shown));
    ui.showStatus(status);
    // Ding only once calibration's done (baseline & threshold).
    reminder.update(threshold ? status : null);

    serverCopy.sendLiveSample(sample);
    if (sample && recording && Date.now() >= recording.startsAt) recording.samples.push(sample);
}

async function startCamera(stream: MediaStream | Promise<MediaStream>, source: "webcam" | "phone"): Promise<void> {
    camera = "pending";
    render();

    // Mirror webcam so moving left moves left on screen; phone usually faces away.
    ui.video.classList.toggle("mirrored", source === "webcam");

    try {
        const started = await stream;
        await startTracking(ui.video, started, onSample);
        if (ui.video.srcObject !== started) return; // Stopped or replaced by another camera while starting.
        camera = "active";
        render();
    } catch (error) {
        stopCamera(error instanceof Error ? error.message : String(error));
    }
}

/** @param errorMessage Shown to user; marks camera as failed rather than stopped. */
function stopCamera(errorMessage?: string): void {
    stopRecording();
    stopTracking(ui.video);
    statusHold.reset();
    reminder.reset();

    camera = errorMessage ? "error" : "idle";
    render();
    if (errorMessage) window.alert(errorMessage);
}

/** Record samples for `kind`'s duration after lead-in, then pass them to its handler. */
function startRecording(kind: CalibrationKind): void {
    if (recording) return;

    const [durationMs, onDone] =
        kind === "baseline" ? [BASELINE_DURATION_MS, onBaselineRecorded] : [THRESHOLD_DURATION_MS, onThresholdRecorded];
    const startsAt = Date.now() + LEAD_IN_MS;

    const timerId = window.setInterval(() => {
        const elapsedMs = Date.now() - startsAt;
        ui.showProgress(elapsedMs, durationMs);
        if (elapsedMs < durationMs) return;

        const samples = stopRecording();
        render();
        if (samples.length) onDone(samples);
        else alertFailure("Could not save recording. Stay in side view so ear, shoulder, and hip are visible.");
    }, RECORDING_TICK_MS);

    recording = { kind, samples: [], startsAt, timerId };
    audio.playCountdown(LEAD_IN_MS / 1000);
    ui.showProgress(-LEAD_IN_MS, durationMs);
    render();
}

/** @returns Samples recorded so far. */
function stopRecording(): Sample[] {
    if (!recording) return [];

    window.clearInterval(recording.timerId);
    const { samples } = recording;
    recording = null;
    return samples;
}

function alertFailure(message: string): void {
    audio.playFailure();
    window.alert(message);
}

/** Also clear threshold (it was measured from old baseline). */
function onBaselineRecorded(samples: Sample[]): void {
    const newBaseline = computeBaseline(samples);

    if (!newBaseline) {
        alertFailure("That looked hunched forward. Sit back in your chair with your head up, and try again.");
        return;
    }

    baseline = newBaseline;
    threshold = null;
    serverCopy.saveBaseline(baseline);
    audio.playSuccess();
    render();
}

/** Save threshold: how far from baseline user leans forward before reminder. */
function onThresholdRecorded(samples: Sample[]): void {
    const newThreshold = baseline && computeThreshold(samples, baseline);

    if (!newThreshold) {
        alertFailure(
            "Didn't detect your head moving forward. Keep your shoulders still, push your head forward, and try again.",
        );
        return;
    }

    threshold = newThreshold;
    serverCopy.saveThreshold(threshold);
    audio.playSuccess();
    render();
}

function main(): void {
    // Load model while user starts camera; any failure shows when they do.
    loadPoseModel().catch(() => {});

    // Browsers only allow sound after user action & camera may start from phone, not a click. Capture phase,
    // so audio is on before clicked button's own handler plays its sound.
    document.addEventListener("click", audio.enableAudio, { capture: true });
    void cameraPageUrl(pairingId).then(ui.showPhoneLink);

    ui.cameraBtn.addEventListener("click", () => {
        if (camera === "active") return stopCamera();

        // Paired phone's camera if there is one, else this device's.
        const phoneStream = phone.stream();
        void (phoneStream ? startCamera(phoneStream, "phone") : startCamera(openCamera(), "webcam"));
    });

    ui.baselineBtn.addEventListener("click", () => startRecording("baseline"));
    ui.thresholdBtn.addEventListener("click", () => startRecording("threshold"));
    render();
}

main();
