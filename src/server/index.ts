/** Server: serve pages, save calibrations & tracking in data/, pass phone video to laptop. */

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import type { IncomingMessage, Server } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import type { WebSocket } from "ws";
import { WebSocketServer } from "ws";
// Node runs TS directly, so needs real file name.
import { lanAddress, lanCertificate, lanHostname } from "./lan.ts";

const PORT = Number(process.env.PORT ?? 5000);

// For phone's camera page (phones only allow camera access over HTTPS).
const HTTPS_PORT = Number(process.env.HTTPS_PORT ?? 5443);
const DATA_DIR = new URL("../../data/", import.meta.url);
const MAX_SAMPLE_BYTES = 4096;
const MAX_VIDEO_FRAME_BYTES = 1024 * 1024;

type CalibrationKind = "baseline" | "threshold";

const REQUIRED_FIELD: Record<CalibrationKind, string> = { baseline: "neckAngle", threshold: "neckAngleChange" };

const saveData = (file: string, json: string): void => writeFileSync(new URL(file, DATA_DIR), json);

const app = new Hono();

app.post("/api/:kind{baseline|threshold}", async (c) => {
    const kind = c.req.param("kind") as CalibrationKind;
    const calibration = await c.req.json<Record<string, unknown>>().catch(() => null);
    if (typeof calibration?.[REQUIRED_FIELD[kind]] !== "number")
        return c.json({ error: `Invalid ${kind} payload.` }, 400);

    saveData(`posture_${kind}.json`, JSON.stringify(calibration, null, 2));

    // Threshold was measured from old baseline (meaningless against new one).
    if (kind === "baseline") rmSync(new URL("posture_threshold.json", DATA_DIR), { force: true });
    return c.body(null, 204);
});

const lanIp = lanAddress();
const certificate = lanIp ? await lanCertificate() : null;
const phoneUrl = lanIp && certificate ? `https://${lanHostname(lanIp)}:${HTTPS_PORT}` : null;

app.get("/api/phone-url", (c) =>
    phoneUrl ? c.json({ url: phoneUrl }) : c.json({ error: "Not on a local network." }, 404),
);

const pages = serveStatic({ root: "./dist" });
app.use("/*", pages);

// Phone's server has only camera page & its files (QR code gives no way into app).
const cameraPageApp = new Hono()
    .use("/camera.html", pages)
    .use("/assets/*", pages)
    .use("/img/*", pages)
    .all("*", (c) => c.redirect("/camera.html"));

const trackingSockets = new WebSocketServer({ noServer: true, maxPayload: MAX_SAMPLE_BYTES });
trackingSockets.on("connection", (socket) => {
    socket.on("message", (sample) => saveData("latest_tracking.json", sample.toString()));
});

type Role = "app" | "camera";

/** Text message to either page of a pair; see `Message` in src/client/phone/shared.ts. */
const message = (type: "joined" | "left" | "ack"): string => JSON.stringify({ type });

const requestUrl = (request: IncomingMessage): URL => new URL(request.url ?? "", "http://localhost");

/** App page & phone camera page of each pairing id. */
const pairs = new Map<string, Partial<Record<Role, WebSocket>>>();

// Relay messages between both pages of a pair (phone's video included) & tell each when the other joins/leaves.
const pairSockets = new WebSocketServer({ noServer: true, maxPayload: MAX_VIDEO_FRAME_BYTES });
pairSockets.on("connection", (socket, request: IncomingMessage) => {
    const params = requestUrl(request).searchParams;
    const id = params.get("id");
    const role = params.get("role");
    if (!id || (role !== "app" && role !== "camera")) return socket.close(1008, "Invalid pairing.");

    const otherRole: Role = role === "app" ? "camera" : "app";
    const pair = pairs.get(id) ?? {};
    pairs.set(id, pair);

    // Newer page (e.g. after reload) replaces old one.
    pair[role]?.close();
    pair[role] = socket;

    if (pair[otherRole]) for (const page of [socket, pair[otherRole]]) page.send(message("joined"));

    socket.on("message", (data, isBinary) => {
        pair[otherRole]?.send(data, { binary: isBinary });

        // Phone sends no more frames while a few are unacked, so weak network can't pile up delay.
        if (isBinary && role === "camera") socket.send(message("ack"));
    });

    socket.on("close", () => {
        if (pair[role] !== socket) return; // Replaced by newer page; pair unaffected.
        delete pair[role];
        if (pair[otherRole]) pair[otherRole].send(message("left"));
        else pairs.delete(id);
    });
});

/** Accept WebSocket connections on `server` at paths `routes` maps to their handlers. */
function acceptSockets(server: Server, routes: Map<string, WebSocketServer>): void {
    server.on("upgrade", (request, socket, head) => {
        const sockets = routes.get(requestUrl(request).pathname);
        if (!sockets) return socket.destroy();

        sockets.handleUpgrade(request, socket, head, (ws) => {
            // E.g. message over `maxPayload`. ws closes socket itself; unhandled, it'd crash server.
            ws.on("error", (error) => console.warn(`WebSocket error: ${error.message}`));
            sockets.emit("connection", ws, request);
        });
    });
}

mkdirSync(DATA_DIR, { recursive: true });
// Only this machine can open app (phones use HTTPS server below). `as Server`: no HTTP/2 options = plain HTTP.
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
