const BASELINE_DURATION_MS = 15000;
const BASELINE_STORAGE_KEY = "posturize.postureBaseline.v1";

const preview = document.querySelector("#camera-preview");
const trackingOverlay = document.querySelector("#tracking-overlay");
const placeholder = document.querySelector("#preview-placeholder");
const cameraIndicator = document.querySelector("#camera-indicator");
const recalibrateButton = document.querySelector("#recalibrate-button");
const baselinePanel = document.querySelector("#baseline-panel");
const baselineProgressBar = document.querySelector("#baseline-progress-bar");
const baselineCountdown = document.querySelector("#baseline-countdown");
const baselineNote = document.querySelector("#baseline-note");
const startButton = document.querySelector("#start-button");
const stopButton = document.querySelector("#stop-button");
const frameCanvas = document.createElement("canvas");
const frameContext = frameCanvas.getContext("2d");

let cameraStream = null;
let frameTimer = null;
let frameSocket = null;
let framePending = false;
let postureBaseline = null;
let baselineCapture = null;

function setCameraActive(active) {
  startButton.disabled = active;
  stopButton.disabled = !active;
  placeholder.hidden = active;
  recalibrateButton.disabled = !active || Boolean(baselineCapture);
  updateBaselineNote();
}

function updateBaselineNote() {
  if (baselineCapture) {
    return;
  }
  baselineNote.textContent = postureBaseline
    ? "Personal baseline saved. Select Establish baseline to recalibrate."
    : "After the camera is on, establish your reference posture (15 seconds, sitting upright).";
}

function loadStoredBaseline() {
  try {
    const raw = window.localStorage.getItem(BASELINE_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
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

function finishBaselineCapture() {
  if (!baselineCapture) {
    return;
  }
  const { samples, timerId, startedAt } = baselineCapture;
  window.clearInterval(timerId);
  baselineCapture = null;
  baselinePanel.hidden = true;
  baselineProgressBar.style.width = "0%";
  baselineCountdown.textContent = "";
  updateBaselineNote();
  setCameraActive(Boolean(cameraStream));

  if (!samples.length) {
    window.alert("Could not save a baseline. Stay in side view so ear, shoulder, and hip are visible.");
    return;
  }

  const average = (values) => values.reduce((a, b) => a + b, 0) / values.length;
  const averagePoint = (key) => ({
    x: average(samples.map((s) => s.points[key].x)),
    y: average(samples.map((s) => s.points[key].y)),
  });

  postureBaseline = {
    capturedAt: new Date().toISOString(),
    sampleCount: samples.length,
    durationMs: Date.now() - startedAt,
    head_forward_offset: average(samples.map((s) => s.head_forward_offset)),
    points: {
      ear: averagePoint("ear"),
      shoulder: averagePoint("shoulder"),
      hip: averagePoint("hip"),
    },
  };
  saveBaseline(postureBaseline);
  updateBaselineNote();
}

function startBaselineCapture() {
  if (!cameraStream || baselineCapture) {
    return;
  }

  const startedAt = Date.now();
  baselineCapture = { startedAt, samples: [], timerId: null };
  baselinePanel.hidden = false;
  recalibrateButton.disabled = true;

  baselineCapture.timerId = window.setInterval(() => {
    const elapsed = Date.now() - startedAt;
    const progress = Math.min(1, elapsed / BASELINE_DURATION_MS);
    const secondsLeft = Math.max(0, Math.ceil((BASELINE_DURATION_MS - elapsed) / 1000));

    baselineProgressBar.style.width = `${Math.round(progress * 100)}%`;
    baselineCountdown.textContent = secondsLeft > 0 ? `${secondsLeft}s remaining` : "Saving…";

    if (elapsed >= BASELINE_DURATION_MS) {
      finishBaselineCapture();
    }
  }, 200);
}

function handleFrameResult(frameResult) {
  if (frameResult.frame_jpeg_base64) {
    showOverlay(frameResult.frame_jpeg_base64);
  }
  if (baselineCapture && frameResult.tracking) {
    baselineCapture.samples.push({
      points: frameResult.points,
      head_forward_offset: frameResult.head_forward_offset,
    });
  }
}

function stopCamera() {
  if (baselineCapture) {
    window.clearInterval(baselineCapture.timerId);
    baselineCapture = null;
    baselinePanel.hidden = true;
  }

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
    frameCanvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error("Could not encode a camera frame."));
      }
    }, "image/jpeg", 0.7);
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
  startButton.disabled = true;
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
updateBaselineNote();

recalibrateButton.textContent = "Establish baseline";
recalibrateButton.addEventListener("click", startBaselineCapture);
startButton.addEventListener("click", startCamera);
stopButton.addEventListener("click", stopCamera);