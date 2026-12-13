<div align="center">

<img alt="posturize" src="public/img/posturize-lockup.svg" width="180">

A small TypeScript CV app that nags you to sit up straight.

[![TypeScript][badge-typescript]][typescript] [![Node.js][badge-node]][node] [![Hono][badge-hono]][hono]
[![MediaPipe][badge-mediapipe]][mediapipe]

</div>

## Run locally

With [Node.js][node] 22.18+:

```sh
npm install
npm start
```

Open <http://localhost:5000> (or set `PORT`) and choose **Start camera**. The browser downloads MediaPipe's pose model
(about 9 MB) from Google, so the laptop needs internet.

For development, `npm run dev` serves with live reload; `npm run check` type-checks.

## Use your phone as the camera (recommended)

A phone propped beside you gets the side view the app needs. With the phone and laptop on the same network, scan the QR
code in the laptop's camera preview, open it in Chrome/Safari (Firefox for Android can't encode video), and allow camera
access; tracking starts when the phone connects.

The phone's page shows only its camera. It encodes H.264 with [WebCodecs][webcodecs], and the laptop's server relays the
video over a WebSocket. Phones only allow cameras over HTTPS, so the QR code uses a [local-ip.sh][local-ip] address with
a trusted certificate.

If a network blocks local-ip.sh, or the phone is on another network, open the app through a
[Cloudflare Quick Tunnel][cloudflare-tunnel] (`cloudflared tunnel --url http://localhost:5000`); the QR code then points
at the tunnel.

> [!CAUTION]
> local-ip.sh's certificate key is public, so someone on the same network could intercept the phone's video. Only use
> the phone camera on networks you trust.

## How it works

Tracking runs in the laptop's browser ([architecture](docs/architecture/architecture.pdf),
[program flow](docs/architecture/program-flow.pdf)):

1. [`tracker.ts`](./src/client/tracker.ts) runs MediaPipe's pose landmarker on each frame and smooths the ear, shoulder,
   and hip facing the camera.
2. From those, it measures the neck angle (ear/shoulder) and trunk angle (shoulder/hip).
3. **Establish baseline** records 5 seconds sitting upright; **Set threshold** records how far your head moves forward.
4. The page shows _Within range_, _Head forward_ or _Leaning forward_, and beeps after 5 seconds of poor posture.

Calibrations last until the page reloads, since they only fit the camera position they were recorded at. The
[server](./src/server/index.ts) keeps JSON copies of them and of the live readings in [`data/`](./data/).

## Credits

Logo adapted from the [shrimp emoji][shrimp] in [Noto Emoji][noto-emoji], © 2013 Google, licensed under
[Apache 2.0](public/img/LICENSE-noto-emoji).

[badge-typescript]: https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white
[typescript]: https://www.typescriptlang.org
[badge-node]: https://img.shields.io/badge/Node.js-22.18%2B-5FA04E?logo=nodedotjs&logoColor=white
[node]: https://nodejs.org
[badge-hono]: https://img.shields.io/badge/Hono-5-E36002?logo=hono&logoColor=white
[hono]: https://hono.dev
[badge-mediapipe]: https://img.shields.io/badge/MediaPipe-Pose-FF6F00?logo=mediapipe&logoColor=white
[mediapipe]: https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker
[webcodecs]: https://developer.mozilla.org/docs/Web/API/WebCodecs_API
[local-ip]: https://local-ip.sh
[cloudflare-tunnel]: https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/
[shrimp]: https://github.com/googlefonts/noto-emoji/blob/main/2D/svg/emoji_u1f990.svg
[noto-emoji]: https://github.com/googlefonts/noto-emoji
