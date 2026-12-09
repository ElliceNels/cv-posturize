// Streams a phone's camera to the app page over WebRTC, with PeerJS. Its free public server introduces the two pages;
// the video then goes straight between them, so the network must let devices reach each other.

import type { MediaConnection, PeerOptions } from "peerjs";
import Peer from "peerjs";

// Pairing ids share PeerJS's server with other apps.
const ID_PREFIX = "posturize-";

// Google's STUN server tells each device its public address. Replaces PeerJS's default, which also lists relay servers
// that no longer exist.
const PEER_OPTIONS: PeerOptions = { config: { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] } };

/** Close `call` when the other device drops out without hanging up (a closed tab, lost Wi-Fi), which PeerJS misses. */
function closeWhenDropped(call: MediaConnection): void {
  call.on("iceStateChanged", (state) => {
    if (state === "disconnected" || state === "failed") call.close();
  });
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
 * For the app page: receive the camera of a phone that opens the camera page with this `id`.
 *
 * @param onStream Gets the phone's camera each time it connects.
 * @param onEnd Called when the phone disconnects.
 */
export function receiveStream(
  id: string,
  onStream: (stream: MediaStream) => void,
  onEnd: () => void,
): { hangUp(): void; close(): void } {
  let call: MediaConnection | null = null;

  const peer = new Peer(ID_PREFIX + id, PEER_OPTIONS);
  peer.on("call", (incoming) => {
    call?.close();
    call = incoming;
    incoming.answer();
    closeWhenDropped(incoming);
    // PeerJS can report the same stream twice.
    incoming.once("stream", onStream);
    incoming.on("close", () => {
      if (call !== incoming) return; // Replaced, or hung up from here.
      call = null;
      onEnd();
    });
  });

  return {
    hangUp() {
      const current = call;
      call = null;
      current?.close();
    },
    /** Hang up, and stop taking calls. */
    close() {
      this.hangUp();
      peer.destroy();
    },
  };
}

export type PhoneState = "connecting" | "streaming" | "disconnected";

/**
 * For the phone: stream `stream` to the app page paired by `id`.
 *
 * @returns `reconnect`, and `setStream` to switch cameras without reconnecting.
 */
export function sendStream(
  id: string,
  stream: MediaStream,
  onChange: (state: PhoneState) => void,
): { reconnect(): void; setStream(stream: MediaStream): void } {
  const peer = new Peer(PEER_OPTIONS);
  let current = stream;
  let call: MediaConnection | null = null;

  const connect = () => {
    call?.close();
    onChange("connecting");
    const outgoing = (call = peer.call(ID_PREFIX + id, current));
    closeWhenDropped(outgoing);
    outgoing.on("iceStateChanged", (state) => {
      if (state === "connected") onChange("streaming");
    });
    outgoing.on("close", () => {
      if (call === outgoing) onChange("disconnected");
    });
  };
  peer.on("open", connect);
  // Most often "peer-unavailable": the laptop's page was closed or reloaded.
  peer.on("error", () => onChange("disconnected"));

  return {
    reconnect: connect,
    setStream(next) {
      current = next;
      const [track] = next.getVideoTracks();
      for (const sender of call?.peerConnection.getSenders() ?? []) void sender.replaceTrack(track ?? null);
    },
  };
}
