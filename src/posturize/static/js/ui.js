import { BASELINE_DURATION_MS, THRESHOLD_DURATION_MS } from "./posture.js";

/** @param {string} id */
const byId = (id) => document.getElementById(id);

export const video = byId("camera-preview");
export const cameraButton = byId("camera-button");
export const baselineButton = byId("baseline-button");
export const thresholdButton = byId("threshold-button");

const overlay = byId("tracking-overlay");
const placeholder = byId("preview-placeholder");
const indicator = byId("camera-indicator");
const baselineNote = byId("baseline-note");
const thresholdNote = byId("threshold-note");
const recordingPanel = byId("recording-panel");
const recordingProgressBar = byId("recording-progress-bar");
const recordingCountdown = byId("recording-countdown");

/** @param {UiState} state */
export function render({ camera, recording, baseline, threshold }) {
  const on = camera === "active";
  indicator.dataset.state = camera;
  placeholder.hidden = on;
  if (!on) {
    overlay.hidden = true;
    overlay.removeAttribute("src");
  }

  cameraButton.textContent = on ? "Stop camera" : "Start camera";
  cameraButton.disabled = camera === "pending";
  baselineButton.disabled = !on || recording;
  thresholdButton.disabled = !on || recording || !baseline;

  recordingPanel.hidden = !recording;
  if (!recording) showProgress(0, 0);

  const needsCamera = !on && "Start your camera first.";
  baselineButton.textContent = baseline ? "Recalibrate baseline" : "Establish baseline";
  baselineNote.textContent = stepNote(
    needsCamera,
    Boolean(baseline),
    `Sit comfortably upright for ${BASELINE_DURATION_MS / 1000} seconds.`,
  );
  thresholdButton.textContent = threshold ? "Recalibrate threshold" : "Set threshold";
  thresholdNote.textContent = stepNote(
    needsCamera || (!baseline && "Set your baseline first."),
    Boolean(threshold),
    `Lean your head forward to where you'd want a reminder, and hold for ${THRESHOLD_DURATION_MS / 1000} seconds.`,
  );
}

/**
 * @param {string | false} missing What must happen before this step, if anything.
 * @param {boolean} saved
 * @param {string} instructions
 */
const stepNote = (missing, saved, instructions) => missing || (saved ? "Saved." : instructions);

/** @param {string} base64Jpeg */
export function showOverlay(base64Jpeg) {
  overlay.src = `data:image/jpeg;base64,${base64Jpeg}`;
  overlay.hidden = false;
}

/**
 * @param {number} progress 0–1
 * @param {number} secondsLeft
 */
export function showProgress(progress, secondsLeft) {
  recordingProgressBar.style.width = `${Math.round(progress * 100)}%`;
  recordingCountdown.textContent = secondsLeft > 0 ? `${secondsLeft}s remaining` : "Saving…";
}
