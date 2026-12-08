<div align="center">

<img alt="posturize" src="public/img/posturize-lockup.svg" width="180">

A small TypeScript CV app that nags you to sit up straight.

[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Node.js](https://img.shields.io/badge/Node.js-22.18%2B-5FA04E?logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![Hono](https://img.shields.io/badge/Hono-5-E36002?logo=hono&logoColor=white)](https://hono.dev)
[![MediaPipe](https://img.shields.io/badge/MediaPipe-Pose-FF6F00?logo=mediapipe&logoColor=white)](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker)

</div>

## Run locally

With [Node.js](https://nodejs.org) 22.18 or newer, from the repository root:

```sh
npm install
npm start
```

This builds the page and serves it at <http://localhost:5000>. Open it and choose **Start camera**; the browser asks for
camera permission, which works on `localhost` without HTTPS. Set `PORT` to use another port.

On first start, the browser downloads MediaPipe's `pose_landmarker_full.task` model (about 9 MB) from Google.

While developing, run `npm run server` and `npm run dev` in two terminals, then open the address Vite prints: the page
reloads on every change. `npm run check` type-checks everything.

## View on a phone with Cloudflare Quick Tunnel

Cloudflare Quick Tunnels provide a temporary HTTPS URL without requiring an account or domain. Install `cloudflared` for
your OS using the
[official downloads](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/),
then open two terminals. Package-manager installs (and the Windows MSI) add the command to PATH; if you use the
standalone binary, run it by its full path as shown below.

In the first terminal, start the app from the repository root (see [Run locally](#run-locally)):

```sh
npm start
```

In the second terminal, start the tunnel:

```sh
cloudflared tunnel --url http://localhost:5000
```

For a standalone binary, use its path instead:

```sh
path/to/cloudflared tunnel --url http://localhost:5000
```

Open the `https://…trycloudflare.com` URL printed by `cloudflared` on your phone, then allow camera access. The phone
does not need to be on the same Wi-Fi. Keep both terminals open while testing; the URL changes each time the tunnel
restarts. Stop the tunnel with **Ctrl+C** when finished.

The Quick Tunnel URL is public to anyone who has it, so do not share it.

## Frame processing

Pose tracking runs in the browser, so video never leaves the device:

1. [`tracker.ts`](./src/client/tracker.ts) runs MediaPipe's pose landmarker (WebAssembly, on the GPU) on every camera
   frame.
2. It picks the ear, shoulder, and hip on the side facing the camera, and measures the neck angle from them.
3. The page draws those points over the live video and compares the angle with your baseline and threshold.
4. **Establish baseline** averages the readings for 15 seconds and stores them in the browser's `localStorage` under
   `posturize.postureBaseline.v1`.

The browser also sends each reading (a few hundred bytes) to the [server](./src/server/index.ts) over a WebSocket. JSON
copies are written under [`data/`](./data/) while the server is running: `latest_tracking.json` (live metrics) and
`posture_baseline.json` (after baseline). See [`data/README.md`](./data/README.md).

## Credits

Logo adapted from the [shrimp emoji](https://github.com/googlefonts/noto-emoji/blob/main/2D/svg/emoji_u1f990.svg) in
[Noto Emoji](https://github.com/googlefonts/noto-emoji), © 2013 Google, licensed under
[Apache 2.0](public/img/LICENSE-noto-emoji).
