const preview = document.querySelector("#camera-preview");
const placeholder = document.querySelector("#preview-placeholder");
const cameraIndicator = document.querySelector("#camera-indicator");
const startButton = document.querySelector("#start-button");
const stopButton = document.querySelector("#stop-button");
const frameCanvas = document.createElement("canvas");
const frameContext = frameCanvas.getContext("2d");

let cameraStream = null;
let frameTimer = null;
let frameSocket = null;
let framePending = false;

function setCameraActive(active) {
  startButton.disabled = active;
  stopButton.disabled = !active;
  placeholder.hidden = active;
}

function stopCamera() {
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

  // Limit transfer and processing cost while preserving the camera aspect ratio.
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
  // Wait for each server acknowledgement so slow processing cannot queue stale frames.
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
    return;
  }
}

function connectFrameSocket() {
  // Match the page security level to avoid mixed-content WebSocket connections.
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
    if (event.data !== "received") {
      stopCamera();
      cameraIndicator.dataset.state = "error";
      window.alert("Could not read the frame acknowledgement from Python.");
      return;
    }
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

startButton.addEventListener("click", startCamera);
stopButton.addEventListener("click", stopCamera);
