const BASELINE_DURATION_MS = 15000;
const BASELINE_STORAGE_KEY = "posturize.postureBaseline.v1";
const THRESHOLD_DURATION_MS = 5000;
const THRESHOLD_STORAGE_KEY = "posturize.alertThreshold.v1";
// A forward lean must exceed this many times the baseline's upright wobble to count.
const MIN_LEAN_SPREADS = 3;

const preview = document.querySelector("#camera-preview");
const trackingOverlay = document.querySelector("#tracking-overlay");
const placeholder = document.querySelector("#preview-placeholder");

const cameraIndicator = document.querySelector("#camera-indicator");
const cameraButton = document.querySelector("#camera-button");

const baselineButton = document.querySelector("#baseline-button");
const baselineNote = document.querySelector("#baseline-note");

const thresholdButton = document.querySelector("#threshold-button");
const thresholdNote = document.querySelector("#threshold-note");

const frameCanvas = document.createElement("canvas");
const frameContext = frameCanvas.getContext("2d");

const recordingPanel = document.querySelector("#recording-panel");
const recordingProgressBar = document.querySelector("#recording-progress-bar");
const recordingCountdown = document.querySelector("#recording-countdown");

let cameraStream = null;
let frameTimer = null;
let frameSocket = null;
let framePending = false;
let postureBaseline = null;
let alertThreshold = null;
let recording = null;

function setCameraActive(active) {
  cameraButton.textContent = active ? "Stop camera" : "Start camera";
  cameraButton.disabled = false;
  placeholder.hidden = active;
  baselineButton.disabled = !active || Boolean(recording);
  thresholdButton.disabled = !active || !postureBaseline || Boolean(recording);
  updateStepText();
}

function updateStepText() {
  baselineButton.textContent = postureBaseline ? "Recalibrate baseline" : "Establish baseline";
  baselineNote.textContent = postureBaseline
    ? "Baseline saved. Recalibrate any time."
    : `Sit comfortably upright for ${BASELINE_DURATION_MS / 1000} seconds.`;
  thresholdButton.textContent = alertThreshold ? "Recalibrate threshold" : "Set threshold";
  thresholdNote.textContent = alertThreshold
    ? "Threshold saved. Recalibrate any time."
    : `Lean your head forward to where you'd want a reminder, and hold for ${THRESHOLD_DURATION_MS / 1000} seconds.`;
}

function loadStored(key) {
  try {
    return JSON.parse(window.localStorage.getItem(key));
  } catch {
    return null;
  }
}

function loadStoredBaseline() {
  const baseline = loadStored(BASELINE_STORAGE_KEY);
  // Baselines saved before the wobble was recorded can't validate a threshold, so make the user re-record.
  return baseline?.head_forward_spread === undefined ? null : baseline;
}

function loadStoredThreshold() {
  const threshold = loadStored(THRESHOLD_STORAGE_KEY);
  // A threshold is measured from one specific baseline and is meaningless against any other.
  return threshold?.baselineCapturedAt === postureBaseline?.capturedAt ? threshold : null;
}

function saveBaseline(baseline) {
  window.localStorage.setItem(BASELINE_STORAGE_KEY, JSON.stringify(baseline));
  fetch("/api/baseline", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(baseline),
  }).catch(() => {
    window.alert("Baseline saved in the browser but could not write posture_baseline.json on the server.");
  });
}

function showOverlay(base64Jpeg) {
  trackingOverlay.src = `data:image/jpeg;base64,${base64Jpeg}`;
  trackingOverlay.hidden = false;
}

function average(values) {
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function standardDeviation(values) {
  const mean = average(values);
  return Math.sqrt(average(values.map((v) => (v - mean) ** 2)));
}

function saveBaselineFrom(samples) {
  const averagePoint = (key) => ({
    x: average(samples.map((s) => s.points[key].x)),
    y: average(samples.map((s) => s.points[key].y)),
  });

  const offsets = samples.map((s) => s.head_forward_offset);

  postureBaseline = {
    capturedAt: new Date().toISOString(),
    sampleCount: samples.length,
    durationMs: BASELINE_DURATION_MS,
    head_forward_offset: average(offsets),
    head_forward_spread: standardDeviation(offsets),
    points: {
      ear: averagePoint("ear"),
      shoulder: averagePoint("shoulder"),
      hip: averagePoint("hip"),
    },
  };
  saveBaseline(postureBaseline);
  alertThreshold = null;
  setCameraActive(Boolean(cameraStream));
}

function saveThresholdFrom(samples) {
  const change = average(samples.map((s) => s.head_forward_offset)) - postureBaseline.head_forward_offset;

  if (Math.abs(change) < MIN_LEAN_SPREADS * postureBaseline.head_forward_spread) {
    window.alert(
      "Didn't detect your head moving forward. Keep your shoulders still, push your head forward, and try again.",
    );
    return;
  }

  alertThreshold = {
    capturedAt: new Date().toISOString(),
    baselineCapturedAt: postureBaseline.capturedAt,
    head_forward_change: change,
  };
  window.localStorage.setItem(THRESHOLD_STORAGE_KEY, JSON.stringify(alertThreshold));
  setCameraActive(Boolean(cameraStream));
}

function startRecording(durationMs, onDone) {
  if (!cameraStream || recording) return;

  const startedAt = Date.now();
  recording = { samples: [], timerId: null };
  recordingPanel.hidden = false;
  setCameraActive(true);

  recording.timerId = window.setInterval(() => {
    const elapsed = Date.now() - startedAt;
    const progress = Math.min(1, elapsed / durationMs);
    const secondsLeft = Math.max(0, Math.ceil((durationMs - elapsed) / 1000));

    recordingProgressBar.style.width = `${Math.round(progress * 100)}%`;
    recordingCountdown.textContent = secondsLeft > 0 ? `${secondsLeft}s remaining` : "Saving…";

    if (elapsed >= durationMs) {
      const samples = stopRecording();

      if (!samples.length) {
        window.alert("Could not save recording. Stay in side view so ear, shoulder, and hip are visible.");
        return;
      }

      onDone(samples);
    }
  }, 200);
}

function stopRecording() {
  if (!recording) return;

  const { samples, timerId } = recording;
  window.clearInterval(timerId);

  recording = null;
  recordingPanel.hidden = true;
  recordingProgressBar.style.width = "0%";
  recordingCountdown.textContent = "";

  setCameraActive(Boolean(cameraStream));
  return samples;
}

function handleFrameResult(frameResult) {
  if (frameResult.frame_jpeg_base64) {
    showOverlay(frameResult.frame_jpeg_base64);
  }
  if (recording && frameResult.tracking) {
    recording.samples.push({
      points: frameResult.points,
      head_forward_offset: frameResult.head_forward_offset,
    });
  }
}

function stopCamera() {
  if (recording) stopRecording();

  if (frameTimer !== null) {
    window.clearTimeout(frameTimer);
    frameTimer = null;
  }
  framePending = false;

  if (cameraStream) {
    cameraStream.getTracks().forEach((track) => track.stop());
    cameraStream = null;
  }

  if (frameSocket) {
    const socket = frameSocket;
    frameSocket = null;
    socket.close();
  }

  preview.srcObject = null;
  trackingOverlay.hidden = true;
  trackingOverlay.removeAttribute("src");
  setCameraActive(false);
  cameraIndicator.dataset.state = "idle";
}

function captureFrame() {
  const sourceWidth = preview.videoWidth;
  const sourceHeight = preview.videoHeight;

  if (sourceWidth === 0 || sourceHeight === 0) {
    return Promise.resolve(null);
  }
  if (!frameContext) {
    return Promise.reject(new Error("Canvas capture is unavailable."));
  }

  const width = Math.min(sourceWidth, 640);
  const height = Math.round(sourceHeight * width / sourceWidth);
  frameCanvas.width = width;
  frameCanvas.height = height;
  frameContext.drawImage(preview, 0, 0, width, height);

  return new Promise((resolve, reject) => {
    frameCanvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error("Could not encode a camera frame."));
        }
      },
      "image/jpeg",
      0.7,
    );
  });
}

async function sendFrame() {
  const socket = frameSocket;
  if (
    !cameraStream ||
    !socket ||
    socket.readyState !== WebSocket.OPEN ||
    framePending
  ) {
    return;
  }

  try {
    const frame = await captureFrame();
    if (!frame) {
      frameTimer = window.setTimeout(sendFrame, 100);
      return;
    }
    if (
      !cameraStream ||
      frameSocket !== socket ||
      socket.readyState !== WebSocket.OPEN
    ) {
      return;
    }

    framePending = true;
    socket.send(frame);
  } catch (error) {
    stopCamera();
    cameraIndicator.dataset.state = "error";
    const message = error instanceof Error ? error.message : "Unknown error";
    window.alert(`Could not send camera frames to the server: ${message}`);
  }
}

function connectFrameSocket() {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const socket = new WebSocket(`${protocol}//${window.location.host}/ws/frames`);
  frameSocket = socket;

  socket.addEventListener("open", () => {
    if (frameSocket === socket && cameraStream) {
      sendFrame();
    } else {
      socket.close();
    }
  });

  socket.addEventListener("message", (event) => {
    if (frameSocket !== socket || !cameraStream) {
      return;
    }

    let frameResult;
    try {
      frameResult = JSON.parse(event.data);
    } catch {
      stopCamera();
      cameraIndicator.dataset.state = "error";
      window.alert("Could not read posture data from the server.");
      return;
    }

    handleFrameResult(frameResult);
    framePending = false;
    frameTimer = window.setTimeout(sendFrame, 100);
  });

  socket.addEventListener("close", () => {
    if (frameSocket !== socket) {
      return;
    }
    frameSocket = null;
    if (cameraStream) {
      stopCamera();
      cameraIndicator.dataset.state = "error";
      window.alert("The connection to the Python frame receiver was closed.");
    }
  });
}

function cameraErrorMessage(error) {
  if (error.name === "NotAllowedError" || error.name === "SecurityError") {
    return "Camera permission was denied. Allow access in your browser settings, then try again.";
  }
  if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
    return "No camera was found. Connect a camera and try again.";
  }
  if (error.name === "NotReadableError" || error.name === "TrackStartError") {
    return "The camera is unavailable. It may be in use by another app.";
  }
  return `Could not start the camera (${error.name || "unknown error"}). Please try again.`;
}

async function startCamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    cameraIndicator.dataset.state = "error";
    window.alert("Camera access requires a supported browser and a secure connection (HTTPS or localhost).");
    return;
  }

  window.preparePostureReminderAudio();
  cameraButton.disabled = true;
  cameraIndicator.dataset.state = "pending";

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: true,
    });

    preview.srcObject = stream;
    await preview.play();
    cameraStream = stream;
    setCameraActive(true);
    cameraIndicator.dataset.state = "active";
    connectFrameSocket();
  } catch (error) {
    if (preview.srcObject) {
      preview.srcObject.getTracks().forEach((track) => track.stop());
      preview.srcObject = null;
    }
    cameraStream = null;
    setCameraActive(false);
    cameraIndicator.dataset.state = "error";
    window.alert(cameraErrorMessage(error));
  }
}

postureBaseline = loadStoredBaseline();
alertThreshold = loadStoredThreshold();
updateStepText();

baselineButton.addEventListener("click", () => startRecording(BASELINE_DURATION_MS, saveBaselineFrom));
thresholdButton.addEventListener("click", () => startRecording(THRESHOLD_DURATION_MS, saveThresholdFrom));
cameraButton.addEventListener("click", () => (cameraStream ? stopCamera() : startCamera()));
