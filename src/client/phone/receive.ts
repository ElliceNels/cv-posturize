/** Laptop's side of phone camera: receive phone's video & turn it back into video stream. */

import type { Message } from "./shared";
import { CODEC, drawAtSize, newCanvasContext, pairSocket } from "./shared";

// Below this many fps for this many seconds in a row, network's too weak for smooth picture.
const WEAK_LINK_FPS = 10;
const WEAK_LINK_SECONDS = 3;

/**
 * Where a phone can open camera page: this page's own address if HTTPS (tunnel), else server's HTTPS
 * address on LAN.
 *
 * @returns `null` if neither.
 */
export async function cameraPageUrl(id: string): Promise<string | null> {
    const pageUrl = (base: string) => new URL(`/camera.html#${id}`, base).href;
    if (location.protocol === "https:") return pageUrl(location.origin);

    const response = await fetch("/api/phone-url").catch(() => null);
    if (!response?.ok) return null;

    const { url }: { url: string } = await response.json();
    return pageUrl(url);
}

/**
 * Show camera of a phone that opens camera page with this `id`. Starts as soon as phone connects.
 *
 * @param onStream Gets phone's video when it connects.
 * @param onEnd Called when phone's video stops while showing (phone left, or server stopped).
 * @param onWeakLink Called each second with whether phone's video is arriving too slowly (while showing).
 * @returns `stream()`, giving phone's video again after camera was stopped, or `null` if no phone is
 *   connected.
 */
export function receiveStream(
    id: string,
    onStream: (stream: MediaStream) => void,
    onEnd: () => void,
    onWeakLink: (weak: boolean) => void,
): { stream(): MediaStream | null } {
    const socket = pairSocket(id, "app");

    // Drawing decoded frames here turns them back into video stream.
    const context = newCanvasContext();
    let decoder: VideoDecoder | null = null;
    let stream: MediaStream | null = null;
    let keyframeNext = false;
    let frameCount = 0;
    let framesThisSecond = 0;
    let slowSeconds = 0;

    const newStream = () => (stream = context.canvas.captureStream());

    setInterval(() => {
        slowSeconds = framesThisSecond < WEAK_LINK_FPS ? slowSeconds + 1 : 0;
        framesThisSecond = 0;
        onWeakLink(Boolean(stream?.active) && slowSeconds >= WEAK_LINK_SECONDS);
    }, 1000);

    function showFrame(frame: VideoFrame): void {
        drawAtSize(context, frame, frame.displayWidth, frame.displayHeight);
        frame.close();
        framesThisSecond++;
        if (!stream) onStream(newStream());
    }

    function decode(data: ArrayBuffer): void {
        // Decoder can only start from keyframe.
        if (keyframeNext && !decoder) {
            decoder = new VideoDecoder({ output: showFrame, error: end });
            decoder.configure({ codec: CODEC, optimizeForLatency: true });
        }

        decoder?.decode(new EncodedVideoChunk({ type: keyframeNext ? "key" : "delta", timestamp: frameCount++, data }));
        keyframeNext = false;
    }

    function end(): void {
        if (decoder?.state !== "closed") decoder?.close();
        decoder = null;
        if (stream?.active) onEnd();
        stream = null;
    }

    socket.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
        if (typeof data !== "string") return decode(data);

        const { type } = JSON.parse(data) as Message;
        if (type === "keyframe") keyframeNext = true;
        else if (type === "left") end();
    };

    socket.onclose = end; // Server stopped.

    return { stream: () => (decoder ? newStream() : null) };
}
