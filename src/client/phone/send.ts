/** Phone's side of phone camera: compress its video & send it to laptop. */

import type { Message } from "./shared";
import { CODEC, drawAtSize, newCanvasContext, pairSocket } from "./shared";

export type PhoneState = "waiting" | "streaming" | "disconnected";

const ENCODER_OPTIONS = {
    codec: CODEC,
    bitrate: 4_000_000, // Plenty for 720p, so movement stays sharp.
    framerate: 30,
    latencyMode: "realtime",
    // In this form, H.264 carries its own decoder setup (app page needs only codec name).
    avc: { format: "annexb" },
} as const;

// While this many sent frames haven't reached server, skip new ones: weak network then lowers frame rate
// instead of piling up delay in its buffers.
const MAX_FRAMES_IN_FLIGHT = 3;

/**
 * Stream what `video` shows to app page paired by `id`, while that page is open.
 *
 * @throws {Error} with user-facing message if this browser can't encode video.
 */
export function sendStream(
    id: string,
    video: HTMLVideoElement,
    onChange: (state: PhoneState) => void,
    onError: (error: Error) => void,
): void {
    // Firefox for Android has no video encoder.
    if (typeof VideoEncoder === "undefined") {
        throw new Error("This browser can't stream video. Open this page in Chrome or Safari.");
    }

    const socket = pairSocket(id, "camera");

    // iPhones hand over camera frames sideways & only turn them upright when showing them, so reading `video`
    // directly sends them sideways. Drawing it here first turns them upright.
    const context = newCanvasContext();
    let streaming = false;
    let keyframeDue = false;
    let framesInFlight = 0;
    let width = 0;
    let height = 0;

    const encoder = new VideoEncoder({
        output(chunk) {
            if (chunk.type === "key") socket.send(JSON.stringify({ type: "keyframe" } satisfies Message));
            const data = new Uint8Array(chunk.byteLength);
            chunk.copyTo(data);
            socket.send(data);
            framesInFlight++;
        },
        error(error) {
            streaming = false;
            socket.onclose = null;
            socket.close();
            onError(new Error(`Couldn't encode the video (${error.message}).`));
        },
    });

    /** @returns `null` while `video` has no frame to read (e.g. while switching cameras). */
    function readFrame(): VideoFrame | null {
        const { videoWidth, videoHeight } = video;
        if (!videoWidth || !videoHeight) return null;

        drawAtSize(context, video, videoWidth, videoHeight);
        return new VideoFrame(context.canvas, { timestamp: performance.now() * 1000 });
    }

    function encode(): void {
        if (framesInFlight >= MAX_FRAMES_IN_FLIGHT || encoder.encodeQueueSize > 1) return;

        const frame = readFrame();
        if (!frame) return;

        // Set up encoder on first frame & when camera switch changes size (restarts with keyframe).
        if (frame.displayWidth !== width || frame.displayHeight !== height) {
            ({ displayWidth: width, displayHeight: height } = frame);
            encoder.configure({ ...ENCODER_OPTIONS, width, height });
        }

        encoder.encode(frame, { keyFrame: keyframeDue });
        keyframeDue = false;
        frame.close();
    }

    // Read whatever `video` shows, so switching cameras needs nothing here.
    const onFrame = () => {
        video.requestVideoFrameCallback(onFrame);
        if (streaming) encode();
    };

    video.requestVideoFrameCallback(onFrame);

    onChange("waiting");

    socket.onmessage = ({ data }: MessageEvent<string>) => {
        const { type } = JSON.parse(data) as Message;
        if (type === "ack") return void framesInFlight--;

        streaming = keyframeDue = type === "joined";
        framesInFlight = 0;
        onChange(streaming ? "streaming" : "waiting");
    };

    socket.onclose = () => {
        streaming = false;
        onChange("disconnected");
    };
}
