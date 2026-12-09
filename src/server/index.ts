import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import type { Server } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { WebSocketServer } from "ws";
// Node runs TypeScript directly, so it needs the real file name.
import { certificateFor, lanAddress } from "./lan.ts";

const PORT = Number(process.env.PORT ?? 5000);
// For the phone's camera page: phones only allow camera access over HTTPS.
const HTTPS_PORT = Number(process.env.HTTPS_PORT ?? 5443);
const DATA_DIR = new URL("../../data/", import.meta.url);
const MAX_SAMPLE_BYTES = 4096;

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

// Where a phone on the same network opens the camera page.
app.get("/api/phone-url", (c) =>
  lanIp ? c.json({ url: `https://${lanIp}:${HTTPS_PORT}` }) : c.json({ error: "Not on a local network." }, 404),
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

mkdirSync(DATA_DIR, { recursive: true });
// A plain HTTP server, since no HTTP/2 options are given.
const server = serve({ fetch: app.fetch, port: PORT }, ({ port }) =>
  console.log(`posturize: http://localhost:${port}`),
) as Server;

// Each live sample from the page goes to data/latest_tracking.json.
new WebSocketServer({ server, path: "/ws/tracking", maxPayload: MAX_SAMPLE_BYTES }).on("connection", (socket) => {
  socket.on("message", (sample) => saveData("latest_tracking.json", sample.toString()));
});

if (lanIp) {
  const options = { createServer: createHttpsServer, serverOptions: await certificateFor(lanIp) };
  serve({ fetch: cameraPageApp.fetch, port: HTTPS_PORT, ...options }, ({ port }) =>
    console.log(`phone camera: https://${lanIp}:${port}`),
  );
}
