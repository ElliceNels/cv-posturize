// The page a phone opens from the QR code: only its camera, streamed to the laptop. It has no way into the app.
import { openCamera } from "./camera";
import type { PhoneState } from "./pairing";
import { sendStream } from "./pairing";
import "./camera-page.css";

const video = document.querySelector<HTMLVideoElement>("#camera-preview")!;
const switchBtn = document.querySelector<HTMLButtonElement>("#switch-camera")!;
const statusLabel = document.querySelector<HTMLElement>("#camera-status")!;

const STATUS_TEXT = {
  waiting: "Waiting for your laptop…",
  streaming: "Streaming to your laptop",
  disconnected: "Disconnected from your laptop. Reload to reconnect.",
} as const satisfies Record<PhoneState, string>;

const showStatus = (text: string) => void (statusLabel.textContent = text);
const showError = (error: unknown) => showStatus(error instanceof Error ? error.message : String(error));

// The back camera first, as it's usually the better one.
let facing: "user" | "environment" = "environment";

/** Open the camera facing `facing`, and show it. */
async function previewCamera(): Promise<MediaStream> {
  // 720p is plenty for pose tracking, and fewer pixels stay sharper when moving.
  const stream = await openCamera(facing, 1280);
  video.srcObject = stream;
  // Mirror the front camera, as phones do, so moving left moves left on screen.
  video.classList.toggle("mirrored", facing === "user");
  return stream;
}

async function main(): Promise<void> {
  const pairingId = location.hash.slice(1);
  if (!pairingId) return showStatus("Scan the QR code on your laptop to open this page.");

  try {
    let stream = await previewCamera();
    let disconnected = false;
    sendStream(
      pairingId,
      video,
      (state) => {
        disconnected = state === "disconnected";
        showStatus(STATUS_TEXT[state]);
      },
      showError,
    );

    switchBtn.hidden = false;
    switchBtn.addEventListener("click", async () => {
      switchBtn.disabled = true;
      // Many phones can't run both cameras at once, so release this one first.
      for (const track of stream.getTracks()) track.stop();
      facing = facing === "user" ? "environment" : "user";
      try {
        stream = await previewCamera();
      } catch (error) {
        showError(error);
      }
      switchBtn.disabled = false;
    });

    // Phones turn the screen off after a while, which stops the camera. The lock ends whenever the page is hidden.
    const keepScreenOn = () => navigator.wakeLock?.request("screen").catch(() => {});

    // Turning the screen off can stop the camera and drop the connection, so start afresh when it comes back on.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible") return;
      const cameraStopped = stream.getVideoTracks().every((track) => track.readyState === "ended");
      if (disconnected || cameraStopped) location.reload();
      else void keepScreenOn();
    });

    await keepScreenOn();
  } catch (error) {
    showError(error);
  }
}

void main();
