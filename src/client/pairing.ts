// Streams a phone's camera to the app page through this app's server. The phone compresses the video with the
// browser's built-in H.264 encoder (WebCodecs), as WebRTC does; the server relays it over WebSockets, which work on
// any network that can load the page.

/**
 * Text messages on a pair socket; each encoded frame goes as a binary message of its own. The server says when the
 * other page joins or leaves, the phone announces each keyframe, and the server acknowledges each frame it gets from the phone.
 */
type Message = { type: "joined" | "left" | "keyframe" | "ack" };

// H.264 baseline, which phones encode in hardware; level 5.1 allows any phone camera size.
const CODEC = "avc1.420033";

const ENCODER_OPTIONS = {
  codec: CODEC,
  bitrate: 4_000_000, // Plenty for 720p, so movement stays sharp.
  framerate: 30,
  latencyMode: "realtime",
  // In this form, H.264 carries its own decoder setup, so the app page needs only the codec name.
  avc: { format: "annexb" },
} as const;

// Below this many frames a second for this many seconds in a row, the Wi-Fi is too weak for a smooth picture.
const WEAK_LINK_FPS = 10;
const WEAK_LINK_SECONDS = 3;

// While this many sent frames haven't reached the server yet, new frames are skipped, so weak Wi-Fi lowers the frame
// rate instead of piling up delay in the network's buffers.
const MAX_FRAMES_IN_FLIGHT = 3;

function pairSocket(id: string, role: "app" | "camera"): WebSocket {
  // ws:// for an http:// page, wss:// for https://.
  const socket = new WebSocket(`${location.origin.replace(/^http/, "ws")}/ws/pair?id=${id}&role=${role}`);
  socket.binaryType = "arraybuffer";
  return socket;
}

/**
 * Where a phone can open the camera page: this page's own address if it's HTTPS (a tunnel), otherwise the server's
 * HTTPS address on the local network.
 *
 * @returns `null` when there's neither.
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
 * For the app page: show the camera of a phone that opens the camera page with this `id`. It starts as soon as the
 * phone connects.
 *
 * @param onStream Gets the phone's video when it connects.
 * @param onEnd Called when the phone's video stops while showing: the phone left, or the server stopped.
 * @param onWeakLink Called each second with whether the phone's video is arriving too slowly, while showing.
 * @returns `stream`, for the phone's video again after stopping it, or `null` when no phone is connected.
 */
export function receiveStream(
  id: string,
  onStream: (stream: MediaStream) => void,
  onEnd: () => void,
  onWeakLink: (weak: boolean) => void,
): { stream(): MediaStream | null } {
  const socket = pairSocket(id, "app");
  // Drawing the decoded frames here turns them back into a video stream.
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d")!;
  let decoder: VideoDecoder | null = null;
  let stream: MediaStream | null = null;
  let keyframeNext = false;
  let frameCount = 0;
  let framesThisSecond = 0;
  let slowSeconds = 0;

  const newStream = () => (stream = canvas.captureStream());

  setInterval(() => {
    slowSeconds = framesThisSecond < WEAK_LINK_FPS ? slowSeconds + 1 : 0;
    framesThisSecond = 0;
    onWeakLink(Boolean(stream?.active) && slowSeconds >= WEAK_LINK_SECONDS);
  }, 1000);

  function showFrame(frame: VideoFrame): void {
    if (canvas.width !== frame.displayWidth || canvas.height !== frame.displayHeight) {
      canvas.width = frame.displayWidth;
      canvas.height = frame.displayHeight;
    }
    context.drawImage(frame, 0, 0);
    frame.close();
    framesThisSecond++;
    if (!stream) onStream(newStream());
  }

  function decode(data: ArrayBuffer): void {
    // A decoder can only start from a keyframe.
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
  socket.onclose = end; // The server stopped.

  return { stream: () => (decoder ? newStream() : null) };
}

export type PhoneState = "waiting" | "streaming" | "disconnected";

/**
 * For the phone: stream what `video` shows to the app page paired by `id`, while that page is open.
 *
 * @throws {Error} with a user-facing message when this browser can't encode video.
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
  // iPhones hand over camera frames sideways and only turn them upright when showing them, so reading `video` directly
  // sends them sideways. Drawing it here first turns them upright.
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d")!;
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

  /** @returns `null` while `video` has no frame to read, such as while switching cameras. */
  function readFrame(): VideoFrame | null {
    const { videoWidth, videoHeight } = video;
    if (!videoWidth || !videoHeight) return null;
    if (canvas.width !== videoWidth || canvas.height !== videoHeight) {
      canvas.width = videoWidth;
      canvas.height = videoHeight;
    }
    context.drawImage(video, 0, 0, videoWidth, videoHeight);
    return new VideoFrame(canvas, { timestamp: performance.now() * 1000 });
  }

  function encode(): void {
    if (framesInFlight >= MAX_FRAMES_IN_FLIGHT || encoder.encodeQueueSize > 1) return;
    const frame = readFrame();
    if (!frame) return;
    // On the first frame, and again when switching cameras changes the size. Starts with a keyframe.
    if (frame.displayWidth !== width || frame.displayHeight !== height) {
      ({ displayWidth: width, displayHeight: height } = frame);
      encoder.configure({ ...ENCODER_OPTIONS, width, height });
    }
    encoder.encode(frame, { keyFrame: keyframeDue });
    keyframeDue = false;
    frame.close();
  }

  // Reads whatever `video` shows, so switching cameras needs nothing here.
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
