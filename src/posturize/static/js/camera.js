const MAX_FRAME_WIDTH = 640;
// At most ~30 frames a second, counting the round trip.
const FRAME_INTERVAL_MS = 33;

const canvas = document.createElement("canvas");

/** @type {HTMLVideoElement | null} */
let video = null;
/** @type {WebSocket | null} */
let socket = null;
let frameTimer = 0;

export const isCameraOn = () => video !== null;

/**
 * Show webcam and stream frames to the server until `stopCamera` is called.
 *
 * @param {HTMLVideoElement} element Element in which the webcam is shown.
 * @param {CameraHandlers} handlers
 *
 * @throws {Error} with a user-facing message when camera can't start.
 */
export async function startCamera(element, handlers) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Camera access requires a supported browser and a secure connection (HTTPS or localhost).");
  }
  video = element;
  try {
    // Without a size, browsers default to 640x480; a large ideal size gets the camera's own resolution.
    element.srcObject = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { width: { ideal: 4096 }, height: { ideal: 4096 } },
    });
    await element.play();
  } catch (error) {
    stopCamera();
    throw new Error(cameraErrorMsg(error));
  }
  openSocket(handlers);
}

/** Stop webcam and close server connection. */
export function stopCamera() {
  window.clearTimeout(frameTimer);
  socket?.close();
  socket = null;
  if (video?.srcObject instanceof MediaStream) video.srcObject.getTracks().forEach((track) => track.stop());
  if (video) video.srcObject = null;
  video = null;
}

/**
 * Open websocket and send one frame at a time, waiting for each reply
 * before the next (so frames don't pile up).
 *
 * @param {CameraHandlers} handlers
 */
function openSocket({ onResult, onError }) {
  const protocol = location.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(`${protocol}//${location.host}/ws/frames`);

  socket = ws;
  // Events from a socket closed by `stopCamera` (or replaced by a restart) must be ignored.
  const isCurrent = () => socket === ws;

  /** @param {string} msg */
  const fail = (msg) => {
    stopCamera();
    onError(msg);
  };

  let sentAt = 0;

  const sendFrame = async () => {
    if (!isCurrent() || !video) return;
    try {
      const frame = await captureFrame(video);
      if (!isCurrent()) return;
      if (frame) {
        sentAt = performance.now();
        ws.send(frame);
      } else frameTimer = window.setTimeout(sendFrame, FRAME_INTERVAL_MS);
    } catch (error) {
      fail(`Could not send camera frames to the server: ${error instanceof Error ? error.message : "Unknown error"}`);
    }
  };

  ws.addEventListener("open", sendFrame);
  ws.addEventListener("message", (event) => {
    if (!isCurrent()) return;
    let result;
    try {
      result = JSON.parse(event.data);
    } catch {
      fail("Could not read posture data from the server.");
      return;
    }

    onResult(result);
    frameTimer = window.setTimeout(sendFrame, FRAME_INTERVAL_MS - (performance.now() - sentAt));
  });

  ws.addEventListener("close", () => {
    if (isCurrent()) fail("The connection to the Python frame receiver was closed.");
  });
}

/**
 * Grab the video's current frame as a JPEG, at most 640 px wide.
 *
 * @param {HTMLVideoElement} source
 * @returns {Promise<Blob | null>} `null` while the video has no frame yet
 */
function captureFrame(source) {
  if (!source.videoWidth || !source.videoHeight) return Promise.resolve(null);

  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.reject(new Error("Canvas capture is unavailable."));

  canvas.width = Math.min(source.videoWidth, MAX_FRAME_WIDTH);
  canvas.height = Math.round((source.videoHeight * canvas.width) / source.videoWidth);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Could not encode a camera frame."))),
      "image/jpeg",
      0.7,
    );
  });
}

/** @param {unknown} error */
function cameraErrorMsg(error) {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "Camera permission was denied. Allow access in your browser settings, then try again.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No camera was found. Connect a camera and try again.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "The camera is unavailable. It may be in use by another app.";
  }
  return `Could not start the camera (${name || "unknown error"}). Please try again.`;
}
