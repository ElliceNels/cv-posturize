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

This builds and serves the page at <http://localhost:5000>. Open it and choose **Start camera**. The browser asks for
camera permission. Set `PORT` to use another port.

On first start, the browser downloads MediaPipe's `pose_landmarker_full.task` model (about 9 MB) from Google.

While developing, run `npm run dev` (Vite + the server), then open the address Vite prints: the page reloads on every
change. `npm run check` type-checks everything.

## Use your phone as the camera

A phone propped up beside you is better at getting a side view than a laptop webcam. With the phone and laptop on the
same network:

1. Run `npm start`.
2. Open <http://localhost:5000> on the laptop; scan the QR code in the camera preview with your phone.
3. The first time on each network, the phone warns that the connection isn't private, because the app makes its own
   certificate. Choose **Advanced**, then **Proceed**. Phones only allow camera access over HTTPS, hence the
   certificate.
4. Allow camera access. The laptop starts tracking as soon as the phone connects.

The phone's page shows only its camera, with a button to switch between front and back; it has no way into the app. The
video goes from the phone to the laptop over WebRTC. [PeerJS](https://peerjs.com)'s free public server introduces the
two devices. The network must let devices reach each other directly; some university Wi-Fi (such as eduroam) doesn't
(use a phone hotspot or alternative network in this case).

Alternatively, open the app through a
[Cloudflare Quick Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/)
(`cloudflared tunnel --url http://localhost:5000`) for a trusted HTTPS address with no warning. The QR code then points
at the tunnel.

## Frame processing

Pose tracking runs in the laptop's browser, so video never reaches the server:

1. [`tracker.ts`](./src/client/tracker.ts) runs MediaPipe's pose landmarker (WebAssembly, on the GPU) on every camera
   frame.
2. It picks the ear, shoulder, and hip on the side facing the camera, and measures the neck angle from them.
3. The page draws those points over the live video and compares the angle with your baseline and threshold.
4. **Establish baseline** averages the readings for 5 seconds and stores them in the browser's `localStorage` under
   `posturize.postureBaseline.v1`.

The browser also sends each reading (a few hundred bytes) to the [server](./src/server/index.ts) over a WebSocket. JSON
copies are written under [`data/`](./data/) while the server is running: `latest_tracking.json` (live metrics) and
`posture_baseline.json` (after baseline). See [`data/README.md`](./data/README.md).

## Credits

Logo adapted from the [shrimp emoji](https://github.com/googlefonts/noto-emoji/blob/main/2D/svg/emoji_u1f990.svg) in
[Noto Emoji](https://github.com/googlefonts/noto-emoji), © 2013 Google, licensed under
[Apache 2.0](public/img/LICENSE-noto-emoji).
