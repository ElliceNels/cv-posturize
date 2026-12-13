import * as audio from "./audio";
import { openCamera } from "./camera";
import {
  BASELINE_DURATION_MS,
  LEAD_IN_MS,
  RECORDING_TICK_MS,
  REMINDER_AFTER_MS,
  STATUS_HOLD_MS,
  THRESHOLD_DURATION_MS,
} from "./config";
import { cameraPageUrl, receiveStream } from "./pairing";
import type { Baseline, CalibrationKind, PostureStatus, Sample, Threshold } from "./posture";
import { classifyPosture, computeBaseline, computeThreshold } from "./posture";
import * as storage from "./storage";
import { loadLandmarker, startTracking, stopTracking } from "./tracker";
import * as ui from "./ui";
import "./styles.css";

let camera: ui.CameraState = "idle";
let baseline: Baseline | null = null;
let threshold: Threshold | null = null;
let recording: { kind: CalibrationKind; samples: Sample[]; startsAt: number; timerId: number } | null = null;
let shownStatus: PostureStatus | null = null;
let pendingStatus: { status: PostureStatus | null; since: number } | null = null;

/** When the head went forward, or the reminder last beeped; `null` while not forward. */
let forwardSince: number | null = null;

// Kept across reloads, so a paired phone reconnects by itself.
const pairingId: string = (sessionStorage.pairingId ??= crypto.randomUUID());

// When a phone scans the QR code, its camera replaces this device's.
const phone = receiveStream(
  pairingId,
  (stream) => startCamera(stream, false),
  () => stopCamera(),
  ui.showWeakLink,
);

const render = () => ui.render({ camera, recording: recording !== null, baseline, threshold });

/** @param sample `null` when tracking is lost. */
function onSample(sample: Sample | null): void {
  ui.drawTracking(sample?.points ?? null);
  const status = holdStatus(classifyPosture(sample, baseline, threshold, recording?.kind === "baseline", shownStatus));
  ui.showStatus(status);
  remindIfForward(status);
  storage.sendLiveSample(sample);
  if (sample && recording && Date.now() >= recording.startsAt) recording.samples.push(sample);
}

/** @param mirrored For this device's camera; the phone's isn't, as it usually faces away. */
async function startCamera(stream: MediaStream | Promise<MediaStream>, mirrored = true): Promise<void> {
  camera = "pending";
  render();
  ui.video.classList.toggle("mirrored", mirrored);
  try {
    const started = await stream;
    await startTracking(ui.video, started, onSample);
    if (ui.video.srcObject !== started) return; // Stopped, or replaced by another camera, while starting.
    camera = "active";
    render();
  } catch (error) {
    stopCamera(error instanceof Error ? error.message : String(error));
  }
}

/**
 * Show posture changes at once (`classifyPosture` keeps them from flickering), but tracking being lost or found only
 * once it has lasted `STATUS_HOLD_MS`, so a frame or two without tracking doesn't flash the label.
 *
 * @returns The status to show.
 */
function holdStatus(status: PostureStatus | null): PostureStatus | null {
  if (status === shownStatus || (status !== "lost" && shownStatus !== "lost")) {
    [shownStatus, pendingStatus] = [status, null];
  } else if (pendingStatus?.status !== status) pendingStatus = { status, since: Date.now() };
  else if (Date.now() - pendingStatus.since >= STATUS_HOLD_MS) [shownStatus, pendingStatus] = [status, null];
  return shownStatus;
}

/** Beep once posture has been poor for `REMINDER_AFTER_MS`, and again every `REMINDER_AFTER_MS` it stays that way. */
function remindIfForward(status: PostureStatus | null): void {
  if (status !== "forward" && status !== "leaning") forwardSince = null;
  else if (forwardSince === null) forwardSince = Date.now();
  else if (Date.now() - forwardSince >= REMINDER_AFTER_MS) {
    audio.playPostureReminder();
    forwardSince = Date.now();
  }
}

/** @param errorMessage Shown to the user, and marks the camera as failed rather than stopped. */
function stopCamera(errorMessage?: string): void {
  stopRecording();
  stopTracking(ui.video);
  shownStatus = pendingStatus = forwardSince = null;
  camera = errorMessage ? "error" : "idle";
  render();
  if (errorMessage) window.alert(errorMessage);
}

/** Record samples for the `kind`'s duration after a lead-in, then pass them to its handler. */
function startRecording(kind: CalibrationKind): void {
  if (recording) return;

  const [durationMs, onDone] =
    kind === "baseline"
      ? [BASELINE_DURATION_MS, onBaselineRecorded]
      : [THRESHOLD_DURATION_MS, onThresholdRecorded];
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

/** Save a baseline (reference) from a set of samples, clearing the threshold since it is no longer valid. */
function onBaselineRecorded(samples: Sample[]): void {
  const newBaseline = computeBaseline(samples);
  if (!newBaseline) {
    alertFailure("That looked hunched forward. Sit back in your chair with your head up, and try again.");
    return;
  }
  baseline = newBaseline;
  threshold = null;
  storage.saveBaseline(baseline);
  audio.playSuccess();
  render();
}

/** Save the threshold: how far from the baseline the user leans forward before a reminder. */
function onThresholdRecorded(samples: Sample[]): void {
  const newThreshold = baseline && computeThreshold(samples, baseline);
  if (!newThreshold) {
    alertFailure(
      "Didn't detect your head moving forward. Keep your shoulders still, push your head forward, and try again.",
    );
    return;
  }
  threshold = newThreshold;
  storage.saveThreshold(threshold);
  audio.playSuccess();
  render();
}

function main(): void {
  // Load the model while the user starts the camera; a failure here shows when they do.
  loadLandmarker().catch(() => {});
  // Browsers only allow sound after a user action, and the camera may start from the phone instead of a click.
  // In the capture phase, so audio is on before the clicked button's own handler plays its sound.
  document.addEventListener("click", audio.enableAudio, { capture: true });
  void cameraPageUrl(pairingId).then(ui.showPhoneLink);
  ui.cameraBtn.addEventListener("click", () => {
    if (camera === "active") return stopCamera();
    // The paired phone's camera if there is one, otherwise this device's.
    const phoneStream = phone.stream();
    void (phoneStream ? startCamera(phoneStream, false) : startCamera(openCamera()));
  });
  ui.baselineBtn.addEventListener("click", () => startRecording("baseline"));
  ui.thresholdBtn.addEventListener("click", () => startRecording("threshold"));
  render();
}

main();
