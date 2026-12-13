/** Open this device's camera, with clear message if it can't. */

declare global {
    // Chrome's constraint, missing from TS's DOM types.
    interface MediaTrackConstraintSet {
        resizeMode?: ConstrainDOMString;
    }
}

/** Phone camera direction: towards user, or away. */
export type Facing = "user" | "environment";

/**
 * Open this device's camera.
 *
 * @param facingMode Phone camera to prefer; laptops ignore it.
 * @param maxSide Longest side to ask for, in px.
 * @throws {Error} with user-facing message if camera can't start.
 */
export async function openCamera(facingMode?: Facing, maxSide = 1920): Promise<MediaStream> {
    if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Camera access requires a supported browser and a secure connection (HTTPS or localhost).");
    }

    try {
        // Without size, browsers default to 640x480. Square ideal suits landscape & portrait cameras alike; "none"
        // stops Chrome cropping to that square (as it does on phones).
        return await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: maxSide }, height: { ideal: maxSide }, resizeMode: "none", facingMode },
        });
    } catch (error) {
        throw new Error(camErrMsg(error));
    }
}

// Keyed by error's `name` (as `getUserMedia` reports it).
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
