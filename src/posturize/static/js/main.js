import { playCountdown, playFailure, playSuccess, preparePostureReminderAudio } from "./audio.js";
import { isCameraOn, startCamera, stopCamera } from "./camera.js";
import { BASELINE_DURATION_MS, baselineFrom, postureStatus, THRESHOLD_DURATION_MS, thresholdFrom } from "./posture.js";
import { addSample, isRecording, startRecording, stopRecording } from "./recorder.js";
import { loadBaseline, loadThreshold, saveBaseline, saveThreshold } from "./storage.js";

import * as ui from "./ui.js";

// Time to turn into position after clicking, before a recording starts counting.
const LEAD_IN_MS = 3000;

/** @type {CameraState} */
let camera = "idle";
let baseline = loadBaseline();
let threshold = loadThreshold();

const render = () => ui.render({ camera, recording: isRecording(), baseline, threshold });

/** @param {FrameResult} result */
function handleResult(result) {
  ui.showTracking(result.tracking ? result.points : null);
  ui.showStatus(postureStatus(result.tracking ? result.neck_angle : null, baseline, threshold));
  if (result.tracking) addSample({ points: result.points, neck_angle: result.neck_angle });
}

async function turnCameraOn() {
  preparePostureReminderAudio();
  camera = "pending";
  render();
  try {
    await startCamera(ui.video, { onResult: handleResult, onError: turnCameraOff });
    camera = "active";
    render();
  } catch (error) {
    turnCameraOff(error instanceof Error ? error.message : String(error));
  }
}

/** @param {string} [errorMessage] Shown to the user, and marks the camera as failed rather than stopped. */
function turnCameraOff(errorMessage) {
  stopRecording();
  stopCamera();
  camera = errorMessage ? "error" : "idle";
  render();
  if (errorMessage) window.alert(errorMessage);
}

/**
 * @param {number} durationMs
 * @param {(samples: Sample[]) => void} save
 */
function record(durationMs, save) {
  /** @param {number} elapsedMs */
  const onProgress = (elapsedMs) => ui.showProgress(elapsedMs, durationMs);
  startRecording(durationMs, LEAD_IN_MS, onProgress, (samples) => {
    render();
    if (samples.length) save(samples);
    else fail("Could not save recording. Stay in side view so ear, shoulder, and hip are visible.");
  });

  playCountdown(LEAD_IN_MS / 1000);
  onProgress(-LEAD_IN_MS);
  render();
}

/** @param {string} message */
function fail(message) {
  playFailure();
  window.alert(message);
}

/**
 * Save a baseline (reference) from a set of samples;
 * Clear any existing threshold since it is no longer valid.
 *
 * @param {Sample[]} samples
 */
function saveBaselineFrom(samples) {
  baseline = baselineFrom(samples);
  threshold = null;
  saveBaseline(baseline);
  playSuccess();
  render();
}

/**
 * Save a threshold (alert point) from a set of samples;
 *
 * The change from their baseline is used to determine when the
 * user has leaned forward enough to trigger a reminder.
 *
 * @param {Sample[]} samples
 */
function saveThresholdFrom(samples) {
  const candidate = baseline && thresholdFrom(samples, baseline);
  if (!candidate) {
    fail("Didn't detect your head moving forward. Keep your shoulders still, push your head forward, and try again.");
    return;
  }
  threshold = candidate;
  saveThreshold(threshold);
  playSuccess();
  render();
}

ui.cameraButton.addEventListener("click", () => (isCameraOn() ? turnCameraOff() : turnCameraOn()));
ui.baselineButton.addEventListener("click", () => record(BASELINE_DURATION_MS, saveBaselineFrom));
ui.thresholdButton.addEventListener("click", () => record(THRESHOLD_DURATION_MS, saveThresholdFrom));
render();
