<div align="center">

<img alt="posturize" src="public/img/posturize-lockup.svg" width="180">

A small TypeScript CV app that nags you to sit up straight.

[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Node.js](https://img.shields.io/badge/Node.js-22.18%2B-5FA04E?logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![Hono](https://img.shields.io/badge/Hono-5-E36002?logo=hono&logoColor=white)](https://hono.dev)
[![MediaPipe](https://img.shields.io/badge/MediaPipe-Pose-FF6F00?logo=mediapipe&logoColor=white)](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker)

</div>

## Run locally

With [Node.js](https://nodejs.org) 22.18+:

```sh
npm install
npm start
```

Open <http://localhost:5000> and choose **Start camera** (set `PORT` for another port). The first start downloads
MediaPipe's pose model (about 9 MB).

For development, `npm run dev` serves with live reload; `npm run check` type-checks.

## Use your phone as the camera

A phone propped beside you gets a better side view. With the phone and laptop on the same network:

1. Scan the QR code in the laptop's camera preview.
2. Allow camera access. The laptop starts tracking as soon as the phone connects.

The phone's page shows only its camera; it has no way into the app. The phone compresses the video with the browser's
built-in H.264 encoder ([WebCodecs](https://developer.mozilla.org/docs/Web/API/WebCodecs_API)), and the laptop's server
relays it over a WebSocket, so it works on any network where the phone can open the page (including eduroam).

Phones only allow camera access over HTTPS, so the QR code uses a [local-ip.sh](https://local-ip.sh) address (like
`192-168-1-5.local-ip.sh`), which points at the laptop and has a trusted certificate. The server downloads it at
startup, so the laptop needs internet the first time. Its private key is public, which is fine for a demo.

If a network blocks those addresses, open the app through a
[Cloudflare Quick Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/)
(`cloudflared tunnel --url http://localhost:5000`) instead; the QR code then points at the tunnel.

## How it works

Pose tracking runs in the laptop's browser:

1. [`tracker.ts`](./src/client/tracker.ts) runs MediaPipe's pose landmarker on every frame.
2. It picks the ear, shoulder, and hip facing the camera, and measures the neck angle.
3. The page draws those points over the video and compares the angle with your baseline and threshold.
4. **Establish baseline** averages 5 seconds of readings. Calibrations last until the page reloads, since a baseline
   only fits the camera position it was recorded at.

The [server](./src/server/index.ts) keeps JSON copies of the readings and calibration in [`data/`](./data/) (see
[`data/README.md`](./data/README.md)).

## Credits

Logo adapted from the [shrimp emoji](https://github.com/googlefonts/noto-emoji/blob/main/2D/svg/emoji_u1f990.svg) in
[Noto Emoji](https://github.com/googlefonts/noto-emoji), © 2013 Google, licensed under
[Apache 2.0](public/img/LICENSE-noto-emoji).
