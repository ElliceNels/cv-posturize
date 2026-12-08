import { BASELINE_DURATION_MS, THRESHOLD_DURATION_MS } from "./posture.js";

/**
 * @param {string} id
 * @returns {any}
 */
const byId = (id) => document.getElementById(id);

export const video = byId("camera-preview");
export const cameraButton = byId("camera-button");
export const baselineButton = byId("baseline-button");
export const thresholdButton = byId("threshold-button");

const overlay = byId("tracking-overlay");
const statusLabel = byId("posture-status");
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
    statusLabel.hidden = true;
  }

  cameraButton.textContent = on ? "Stop camera" : "Start camera";
  cameraButton.disabled = camera === "pending";
  baselineButton.disabled = !on || recording;
  thresholdButton.disabled = !on || recording || !baseline;

  recordingPanel.hidden = !recording;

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

/** @type {Record<PostureStatus, string>} */
const STATUS_TEXT = {
  within: "Within range",
  forward: "Head forward",
  lost: "Tracking lost — use a side view",
};

/** @param {PostureStatus | null} status `null` hides the label. */
export function showStatus(status) {
  statusLabel.hidden = !status;
  if (!status) return;
  statusLabel.textContent = STATUS_TEXT[status];
  statusLabel.dataset.status = status;
}

/**
 * @param {number} elapsedMs Time since the recording started; negative during the lead-in.
 * @param {number} durationMs
 */
export function showProgress(elapsedMs, durationMs) {
  const secondsLeft = Math.ceil((durationMs - elapsedMs) / 1000);
  recordingProgressBar.style.width = `${Math.min(100, Math.max(0, (elapsedMs / durationMs) * 100))}%`;
  if (elapsedMs < 0) recordingCountdown.textContent = `Get into position… ${Math.ceil(-elapsedMs / 1000)}`;
  else recordingCountdown.textContent = secondsLeft > 0 ? `${secondsLeft}s remaining` : "Saving…";
}
