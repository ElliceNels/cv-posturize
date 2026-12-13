/**
 * What both sides of phone camera share.
 *
 * Phone can be the camera: it opens camera page from QR code & streams its video to app page through
 * this app's server. Phone compresses video with browser's built-in H.264 encoder (WebCodecs), like
 * video calls; server passes it on over WebSockets (work on any network that can load page).
 *
 * H.264 sends full picture (keyframe) now & then, with only changes in frames between, so app page can
 * only start showing video from keyframe.
 */

import { openSocket } from "../socket";

/**
 * Text message between two pages; each video frame goes as its own binary message.
 *
 * - `joined` / `left`: from server, when the other page connects/disconnects.
 * - `keyframe`: from phone, just before keyframe.
 * - `ack`: from server to phone, for each frame it gets.
 */
export type Message = { type: "joined" | "left" | "keyframe" | "ack" };

// H.264 baseline (phones encode it in hardware); level 5.1 allows any phone camera size.
export const CODEC = "avc1.420033";

export function pairSocket(id: string, role: "app" | "camera"): WebSocket {
    const socket = openSocket(`/ws/pair?id=${id}&role=${role}`);
    socket.binaryType = "arraybuffer";
    return socket;
}

/** @throws {Error} if this browser can't draw on a canvas. */
export function newCanvasContext(): CanvasRenderingContext2D {
    const context = document.createElement("canvas").getContext("2d");
    if (!context) throw new Error("This browser can't draw video frames.");
    return context;
}

export function drawAtSize(
    context: CanvasRenderingContext2D,
    image: CanvasImageSource,
    width: number,
    height: number,
): void {
    const { canvas } = context;
    if (canvas.width !== width || canvas.height !== height) [canvas.width, canvas.height] = [width, height];
    context.drawImage(image, 0, 0, width, height);
}
