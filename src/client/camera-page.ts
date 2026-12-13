/**
 * Phone's camera page (opened from QR code): show phone's camera & stream it to laptop.
 * It has no way into app.
 */

import type { Facing } from "./camera";
import { openCamera } from "./camera";
import { byId } from "./dom";
import type { PhoneState } from "./phone/send";
import { sendStream } from "./phone/send";
import "./camera-page.css";

const video = byId<HTMLVideoElement>("camera-preview");
const switchBtn = byId<HTMLButtonElement>("switch-camera");
const statusLabel = byId("camera-status");

const STATUS_TEXT = {
    waiting: "Waiting for your laptop…",
    streaming: "Streaming to your laptop",
    disconnected: "Disconnected from your laptop. Reload to reconnect.",
} as const satisfies Record<PhoneState, string>;

function showStatus(text: string): void {
    statusLabel.textContent = text;
}

const showError = (error: unknown) => showStatus(error instanceof Error ? error.message : String(error));

// Back camera first (usually better one).
let facing: Facing = "environment";

async function previewCamera(): Promise<MediaStream> {
    // 720p is plenty for pose tracking & fewer pixels stay sharper when moving.
    const stream = await openCamera(facing, 1280);
    video.srcObject = stream;

    // Mirror front camera (as phones do), so moving left moves left on screen.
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

        // Phones turn screen off after a while, stopping camera. Lock ends whenever page is hidden.
        const keepScreenOn = () => navigator.wakeLock?.request("screen").catch(() => {});

        // Screen off can stop camera & drop connection, so start afresh when it comes back on.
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
