declare global {
  // Chrome's constraint, missing from TypeScript's DOM types.
  interface MediaTrackConstraintSet {
    resizeMode?: ConstrainDOMString;
  }
}

/**
 * Open this device's camera.
 *
 * @param facingMode The phone camera to prefer; laptops ignore it.
 * @param maxSide The longest side to ask for, in pixels.
 * @throws {Error} with a user-facing message when the camera can't start.
 */
export async function openCamera(facingMode?: "user" | "environment", maxSide = 1920): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Camera access requires a supported browser and a secure connection (HTTPS or localhost).");
  }
  try {
    // Without a size, browsers default to 640x480. A square ideal suits landscape and portrait cameras alike; "none"
    // stops Chrome cropping the picture to that square, as it does on phones.
    return await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: maxSide }, height: { ideal: maxSide }, resizeMode: "none", facingMode },
    });
  } catch (error) {
    throw new Error(camErrMsg(error));
  }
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
