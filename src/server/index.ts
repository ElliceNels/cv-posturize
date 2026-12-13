import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import type { IncomingMessage, Server } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import type { WebSocket } from "ws";
import { WebSocketServer } from "ws";
// Node runs TypeScript directly, so it needs the real file name.
import { lanAddress, lanCertificate, lanHostname } from "./lan.ts";

const PORT = Number(process.env.PORT ?? 5000);
// For the phone's camera page: phones only allow camera access over HTTPS.
const HTTPS_PORT = Number(process.env.HTTPS_PORT ?? 5443);
const DATA_DIR = new URL("../../data/", import.meta.url);
const MAX_SAMPLE_BYTES = 4096;
const MAX_VIDEO_FRAME_BYTES = 1024 * 1024;

type CalibrationKind = "baseline" | "threshold";

// A field every valid payload of that kind has.
const REQUIRED_FIELD: Record<CalibrationKind, string> = { baseline: "neckAngle", threshold: "neckAngleChange" };

const saveData = (file: string, json: string): void => writeFileSync(new URL(file, DATA_DIR), json);

const app = new Hono();

// Keep a copy of each calibration in data/posture_<kind>.json.
app.post("/api/:kind{baseline|threshold}", async (c) => {
  const kind = c.req.param("kind") as CalibrationKind;
  const calibration = await c.req.json<Record<string, unknown>>().catch(() => null);
  if (typeof calibration?.[REQUIRED_FIELD[kind]] !== "number")
    return c.json({ error: `Invalid ${kind} payload.` }, 400);

  saveData(`posture_${kind}.json`, JSON.stringify(calibration, null, 2));
  // A threshold is measured from the old baseline, so it's meaningless against the new one.
  if (kind === "baseline") rmSync(new URL("posture_threshold.json", DATA_DIR), { force: true });
  return c.body(null, 204);
});

const lanIp = lanAddress();
const certificate = lanIp ? await lanCertificate() : null;
const phoneUrl = lanIp && certificate ? `https://${lanHostname(lanIp)}:${HTTPS_PORT}` : null;

// Where a phone on the same network opens the camera page.
app.get("/api/phone-url", (c) =>
  phoneUrl ? c.json({ url: phoneUrl }) : c.json({ error: "Not on a local network." }, 404),
);

// The pages, built by Vite into dist/.
const pages = serveStatic({ root: "./dist" });
app.use("/*", pages);

// The phone's server has only the camera page and its files, so the QR code gives no way into the app.
const cameraPageApp = new Hono()
  .use("/camera.html", pages)
  .use("/assets/*", pages)
  .use("/img/*", pages)
  .all("*", (c) => c.redirect("/camera.html"));

// Each live sample from the page goes to data/latest_tracking.json.
const trackingSockets = new WebSocketServer({ noServer: true, maxPayload: MAX_SAMPLE_BYTES });
trackingSockets.on("connection", (socket) => {
  socket.on("message", (sample) => saveData("latest_tracking.json", sample.toString()));
});

type Role = "app" | "camera";

const ACK = JSON.stringify({ type: "ack" });

/** The app page and phone camera page of each pairing id. */
const pairs = new Map<string, Partial<Record<Role, WebSocket>>>();

// Relays messages between the two pages of a pair (the phone's video included), and tells each when the other joins
// or leaves.
const pairSockets = new WebSocketServer({ noServer: true, maxPayload: MAX_VIDEO_FRAME_BYTES });
pairSockets.on("connection", (socket, request: IncomingMessage) => {
  const params = new URL(request.url ?? "", "http://localhost").searchParams;
  const id = params.get("id");
  const role = params.get("role");
  if (!id || (role !== "app" && role !== "camera")) return socket.close(1008, "Invalid pairing.");

  const otherRole: Role = role === "app" ? "camera" : "app";
  const pair = pairs.get(id) ?? {};
  pairs.set(id, pair);
  // A newer page, such as after a reload, replaces the old one.
  pair[role]?.close();
  pair[role] = socket;

  const joined = JSON.stringify({ type: "joined" });
  if (pair[otherRole]) for (const page of [socket, pair[otherRole]]) page.send(joined);

  socket.on("message", (data, isBinary) => {
    pair[otherRole]?.send(data, { binary: isBinary });
    // The phone sends no more frames while a few are unacknowledged, so weak Wi-Fi can't pile up delay.
    if (isBinary && role === "camera") socket.send(ACK);
  });
  socket.on("close", () => {
    if (pair[role] !== socket) return; // Replaced.
    delete pair[role];
    if (pair[otherRole]) pair[otherRole].send(JSON.stringify({ type: "left" }));
    else pairs.delete(id);
  });
});

/** Accept WebSocket connections on `server`, at the paths `routes` maps to their handlers. */
function acceptSockets(server: Server, routes: Map<string, WebSocketServer>): void {
  server.on("upgrade", (request, socket, head) => {
    const sockets = routes.get(new URL(request.url ?? "", "http://localhost").pathname);
    if (!sockets) return socket.destroy();
    sockets.handleUpgrade(request, socket, head, (ws) => {
      // Such as a message over `maxPayload`. ws closes the socket itself; unhandled, the error would crash the server.
      ws.on("error", (error) => console.warn(`WebSocket error: ${error.message}`));
      sockets.emit("connection", ws, request);
    });
  });
}

mkdirSync(DATA_DIR, { recursive: true });
// A plain HTTP server, since no HTTP/2 options are given. Only this machine can open the app; phones get the HTTPS one.
const server = serve({ fetch: app.fetch, port: PORT, hostname: "127.0.0.1" }, ({ port }) =>
  console.log(`posturize: http://localhost:${port}`),
) as Server;
acceptSockets(
  server,
  new Map([
    ["/ws/tracking", trackingSockets],
    ["/ws/pair", pairSockets],
  ]),
);

if (phoneUrl && certificate) {
  const options = { createServer: createHttpsServer, serverOptions: certificate };
  const phoneServer = serve({ fetch: cameraPageApp.fetch, port: HTTPS_PORT, ...options }, () =>
    console.log(`phone camera: ${phoneUrl}`),
  ) as Server;
  acceptSockets(phoneServer, new Map([["/ws/pair", pairSockets]]));
}
