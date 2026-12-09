// The page a phone opens from the QR code: only its camera, streamed to the laptop. It has no way into the app.
import { openCamera } from "./camera";
import type { PhoneState } from "./pairing";
import { sendStream } from "./pairing";
import "./camera-page.css";

const video = document.querySelector<HTMLVideoElement>("#camera-preview")!;
const switchBtn = document.querySelector<HTMLButtonElement>("#switch-camera")!;
const reconnectBtn = document.querySelector<HTMLButtonElement>("#reconnect")!;
const statusLabel = document.querySelector<HTMLElement>("#camera-status")!;

const STATUS_TEXT = {
  connecting: "Connecting to your laptop…",
  streaming: "Streaming to your laptop",
  disconnected: "Disconnected from your laptop",
} as const satisfies Record<PhoneState, string>;

const showStatus = (text: string) => void (statusLabel.textContent = text);
const showError = (error: unknown) => showStatus(error instanceof Error ? error.message : String(error));

// The back camera first, as it's usually the better one.
let facing: "user" | "environment" = "environment";

/** Open the camera facing `facing`, and show it. */
async function previewCamera(): Promise<MediaStream> {
  const stream = await openCamera(facing);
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
    const laptop = sendStream(pairingId, stream, (state) => {
      showStatus(STATUS_TEXT[state]);
      reconnectBtn.hidden = state !== "disconnected";
    });

    reconnectBtn.addEventListener("click", laptop.reconnect);
    switchBtn.hidden = false;
    switchBtn.addEventListener("click", async () => {
      switchBtn.disabled = true;
      // Many phones can't run both cameras at once, so release this one first.
      for (const track of stream.getTracks()) track.stop();
      facing = facing === "user" ? "environment" : "user";
      try {
        stream = await previewCamera();
        laptop.setStream(stream);
      } catch (error) {
        showError(error);
      }
      switchBtn.disabled = false;
    });

    // Phones turn the screen off after a while, which stops the camera.
    await navigator.wakeLock?.request("screen").catch(() => {});
  } catch (error) {
    showError(error);
  }
}

void main();
