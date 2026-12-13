/** Everything app page shows: buttons, step notes, tracking overlay, status label, QR code & progress bar. */

import { renderSVG } from "uqr";
import { BASELINE_DURATION_MS, THRESHOLD_DURATION_MS } from "./config";
import { byId } from "./dom";
import type { Baseline, Point, Points, PostureStatus, Threshold } from "./posture";

export type CameraState = "idle" | "pending" | "active" | "error";

type UiState = { camera: CameraState; recording: boolean; baseline: Baseline | null; threshold: Threshold | null };

export const video = byId<HTMLVideoElement>("camera-preview");
export const cameraBtn = byId<HTMLButtonElement>("camera-button");
export const baselineBtn = byId<HTMLButtonElement>("baseline-button");
export const thresholdBtn = byId<HTMLButtonElement>("threshold-button");

const trackingOverlay = byId<SVGSVGElement>("tracking-overlay");
const trackingLine = byId<SVGPolylineElement>("tracking-line");

const BODY_POINTS = ["ear", "shoulder", "hip"] as const;
const trackingDots = BODY_POINTS.map((name) => [name, byId<SVGCircleElement>(`tracking-${name}`)] as const);

const statusLabel = byId("posture-status");
const weakLinkWarning = byId("weak-link-warning");
const cameraPlaceholder = byId("preview-placeholder");
const cameraIndicator = byId("camera-indicator");
const cameraStep = byId("camera-step");
const baselineStep = byId("baseline-step");
const thresholdStep = byId("threshold-step");
const baselineNote = byId("baseline-note");
const thresholdNote = byId("threshold-note");
const recordingPanel = byId("recording-panel");
const recordingProgressBar = byId("recording-progress-bar");
const recordingCountdown = byId("recording-countdown");
const phoneQr = byId("phone-qr");
const phoneNote = byId("phone-note");

export function render({ camera, recording, baseline, threshold }: UiState): void {
    const cameraOn = camera === "active";
    cameraIndicator.dataset.state = camera;

    // Hidden while starting too (video already plays while pose model loads).
    cameraPlaceholder.hidden = cameraOn || camera === "pending";

    if (!cameraOn) {
        drawTracking(null);
        showStatus(null);
    }

    cameraBtn.textContent = cameraOn ? "Stop camera" : "Start camera";
    cameraBtn.disabled = camera === "pending";
    baselineBtn.disabled = !cameraOn || recording;
    thresholdBtn.disabled = !cameraOn || recording || !baseline;

    recordingPanel.hidden = !recording;

    cameraStep.toggleAttribute("data-done", cameraOn);
    baselineStep.toggleAttribute("data-done", Boolean(baseline));
    thresholdStep.toggleAttribute("data-done", Boolean(threshold));

    const needsCamera = !cameraOn && "Start your camera first.";
    baselineBtn.textContent = baseline ? "Recalibrate baseline" : "Establish baseline";

    baselineNote.textContent = stepNoteText(
        needsCamera,
        Boolean(baseline),
        `Sit comfortably upright for ${BASELINE_DURATION_MS / 1000} seconds.`,
    );

    thresholdBtn.textContent = threshold ? "Recalibrate threshold" : "Set threshold";

    thresholdNote.textContent = stepNoteText(
        needsCamera || (!baseline && "Set your baseline first."),
        Boolean(threshold),
        `Lean your head forward to where you'd want a reminder, and hold for ${THRESHOLD_DURATION_MS / 1000} seconds.`,
    );
}

/** @param missing What must happen before this step, if anything. */
function stepNoteText(missing: string | false, saved: boolean, instructions: string): string {
    return missing || (saved ? "Saved." : instructions);
}

/** @param points Fractions (0–1) of video's width & height; `null` hides overlay. */
export function drawTracking(points: Points | null): void {
    // SVG elements have no `hidden` property, only attribute.
    trackingOverlay.toggleAttribute("hidden", !points);
    if (!points) return;

    // 100 units tall, so dot & line sizes don't depend on camera resolution.
    const width = (100 * video.videoWidth) / video.videoHeight;
    trackingOverlay.setAttribute("viewBox", `0 0 ${width} 100`);

    const toOverlayCoords = ({ x, y }: Point) => [x * width, y * 100] as const;

    for (const [name, dot] of trackingDots) {
        const [x, y] = toOverlayCoords(points[name]);
        dot.setAttribute("cx", String(x));
        dot.setAttribute("cy", String(y));
    }

    trackingLine.setAttribute("points", BODY_POINTS.map((name) => toOverlayCoords(points[name])).join(" "));
}

const STATUS_TEXT = {
    upright: "Good posture",
    hunched: "Sit back: you're hunched forward",
    within: "Within range",
    forward: "Head forward",
    leaning: "Leaning forward",
    lost: "Tracking lost: use a side view",
} as const satisfies Record<PostureStatus, string>;

/** @param status `null` hides label. */
export function showStatus(status: PostureStatus | null): void {
    statusLabel.hidden = !status;
    if (!status) return;

    statusLabel.textContent = STATUS_TEXT[status];
    statusLabel.dataset.status = status;
}

export function showWeakLink(weak: boolean): void {
    weakLinkWarning.hidden = !weak;
}

/** @param url Phone camera page's address, or `null` if there's no network a phone could open it on. */
export function showPhoneLink(url: string | null): void {
    phoneQr.hidden = !url;
    if (url) phoneQr.innerHTML = renderSVG(url, { border: 1, blackColor: "#20342e" });
    phoneNote.textContent = url
        ? "Scan with a phone on the same Wi-Fi to use it as the camera"
        : "Connect to Wi-Fi to use your phone as the camera";
}

/** @param elapsedMs Time since recording started; negative during lead-in. */
export function showProgress(elapsedMs: number, durationMs: number): void {
    const secondsLeft = Math.ceil((durationMs - elapsedMs) / 1000);
    recordingProgressBar.style.width = `${Math.min(100, Math.max(0, (elapsedMs / durationMs) * 100))}%`;

    if (elapsedMs < 0) recordingCountdown.textContent = `Get into position… ${Math.ceil(-elapsedMs / 1000)}`;
    else recordingCountdown.textContent = secondsLeft > 0 ? `${secondsLeft}s remaining` : "Saving…";
}
