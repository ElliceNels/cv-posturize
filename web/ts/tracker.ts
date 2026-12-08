import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import { PoseLandmarker } from "@mediapipe/tasks-vision";
import wasmLoaderPath from "@mediapipe/tasks-vision/vision_wasm_internal.js?url";
import wasmBinaryPath from "@mediapipe/tasks-vision/vision_wasm_internal.wasm?url";
import type { Point, Sample } from "./posture";

const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

// BlazePose landmark indices: nose, then left and right side of the body.
const NOSE = 0;
const LEFT = { ear: 7, shoulder: 11, hip: 23 };
const RIGHT = { ear: 8, shoulder: 12, hip: 24 };

// Ignore landmarks with visibility below this (0 = hidden, 1 = confident).
const MIN_VISIBILITY = 0.5;

let landmarker: PoseLandmarker | undefined;

function loadLandmarker(): Promise<PoseLandmarker> {
  return PoseLandmarker.createFromOptions(
    { wasmLoaderPath, wasmBinaryPath },
    { baseOptions: { modelAssetPath: MODEL_URL, delegate: "GPU" }, runningMode: "VIDEO" },
  ).catch(() => {
    throw new Error("Could not load the pose model. Check your internet connection and try again.");
  });
}

/**
 * Show the camera in `video` and run pose tracking on each of its frames until `stopTracking`.
 *
 * @param onSample Gets each frame's sample, or `null` when tracking is lost.
 * @throws {Error} with a user-facing message when the camera or pose model can't start.
 */
export async function startTracking(video: HTMLVideoElement, onSample: (sample: Sample | null) => void): Promise<void> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Camera access requires a supported browser and a secure connection (HTTPS or localhost).");
  }

  const pose = (landmarker ??= await loadLandmarker());

  let stream: MediaStream;
  try {
    // Without a size, browsers default to 640x480. A square ideal keeps the camera's own shape, up to 1080p.
    stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1920 } } });
    video.srcObject = stream;
    await video.play();
  } catch (error) {
    stopTracking(video);
    throw new Error(camErrMsg(error));
  }

  const onFrame = (now: DOMHighResTimeStamp) => {
    if (video.srcObject !== stream) return; // Stopped, or restarted with a new stream that has its own loop.
    const [landmarks] = pose.detectForVideo(video, now).landmarks;
    onSample(landmarks ? sampleFromLandmarks(landmarks, video.videoWidth, video.videoHeight) : null);
    video.requestVideoFrameCallback(onFrame);
  };

  video.requestVideoFrameCallback(onFrame);
}

export function stopTracking(video: HTMLVideoElement): void {
  if (video.srcObject instanceof MediaStream) {
    for (const track of video.srcObject.getTracks()) track.stop();
  }
  video.srcObject = null;
}

/** Ear, shoulder, and hip on the side that faces the camera, or `null` if neither side is clearly visible. */
function sampleFromLandmarks(landmarks: NormalizedLandmark[], width: number, height: number): Sample | null {
  // BlazePose always returns all 33 landmarks.
  const landmark = (index: number) => landmarks[index]!;
  const visibility = (side: typeof LEFT) => Math.min(...Object.values(side).map((i) => landmark(i).visibility));

  const side = visibility(LEFT) >= visibility(RIGHT) ? LEFT : RIGHT;
  if (visibility(side) < MIN_VISIBILITY) return null;

  const point = (index: number): Point => ({ x: landmark(index).x, y: landmark(index).y });
  const ear = point(side.ear);
  const shoulder = point(side.shoulder);

  // Forward is the way the nose points, so this works whichever way the user faces the camera.
  const facing = landmark(NOSE).x >= ear.x ? 1 : -1;

  // Landmarks are fractions of the frame's width and height; convert to pixels so the angle is true.
  const earBeyondShoulderPx = (ear.x - shoulder.x) * width * facing;
  const earAboveShoulderPx = (shoulder.y - ear.y) * height;

  return {
    points: { ear, shoulder, hip: point(side.hip) },
    // Degrees the shoulder-to-ear line leans forward from vertical (negative = leans back).
    neckAngle: (Math.atan2(earBeyondShoulderPx, earAboveShoulderPx) * 180) / Math.PI,
  };
}

// Keyed by the error's `name`, as `getUserMedia` reports it.
const CAMERA_ERRORS: Record<string, string> = {
  NotAllowedError: "Camera permission was denied. Allow access in your browser settings, then try again.",
  SecurityError: "Camera permission was denied. Allow access in your browser settings, then try again.",
  NotFoundError: "No camera was found. Connect a camera and try again.",
  NotReadableError: "The camera is unavailable. It may be in use by another app.",
};

function camErrMsg(error: unknown): string {
  const name = error instanceof Error ? error.name : "unknown error";
  return CAMERA_ERRORS[name] ?? `Could not start the camera (${name}). Please try again.`;
}
