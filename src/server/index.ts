import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import type { Server } from "node:http";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { WebSocketServer } from "ws";

const PORT = Number(process.env.PORT ?? 5000);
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

// The page, built by Vite into dist/.
app.use("/*", serveStatic({ root: "./dist" }));

mkdirSync(DATA_DIR, { recursive: true });
// A plain HTTP server, since no HTTP/2 options are given.
const server = serve({ fetch: app.fetch, port: PORT }, ({ port }) =>
  console.log(`posturize: http://localhost:${port}`),
) as Server;

// Each live sample from the page goes to data/latest_tracking.json.
new WebSocketServer({ server, path: "/ws/tracking", maxPayload: MAX_SAMPLE_BYTES }).on("connection", (socket) => {
  socket.on("message", (sample) => saveData("latest_tracking.json", sample.toString()));
});
