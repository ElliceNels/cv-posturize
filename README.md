<div align="center">

<img alt="posturize" src="src/posturize/static/img/posturize-lockup.svg" width="180">

A small Flask CV app that nags you to sit up straight.

[![Python](https://img.shields.io/badge/Python-3.12%2B-3776AB?logo=python&logoColor=white)](https://www.python.org)
[![Flask](https://img.shields.io/badge/Flask-3-3BABC3?logo=flask&logoColor=white)](https://flask.palletsprojects.com)
[![MediaPipe](https://img.shields.io/badge/MediaPipe-Pose-FF6F00?logo=mediapipe&logoColor=white)](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker)
[![OpenCV](https://img.shields.io/badge/OpenCV-4-5C3EE8?logo=opencv&logoColor=white)](https://opencv.org)

</div>

## Run locally

From the repository root, either use [uv](https://docs.astral.sh/uv/):

```sh
uv run -m posturize.app
```

or plain pip (Python 3.12+):

```sh
python -m venv .venv
source .venv/bin/activate  # Windows (Powershell): .\.venv\Scripts\Activate.ps1
python -m pip install -e .
python -m posturize.app
```

Open <http://localhost:5000> in a browser and choose **Start camera**.
The browser will ask for camera permission. Camera access uses the browser's
`getUserMedia` API and works on `localhost` for development.

On first run, MediaPipe downloads `pose_landmarker_lite.task` into the user cache dir (`~/.cache/posturize/` on Linux,
`%LOCALAPPDATA%\posturize\Cache\` on Windows).

## View on a phone with Cloudflare Quick Tunnel

Cloudflare Quick Tunnels provide a temporary HTTPS URL without requiring an
account or domain. Install `cloudflared` for your OS using the
[official downloads](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/),
then open two terminals. Package-manager installs (and the Windows MSI) add the
command to PATH; if you use the standalone binary, run it by its full path as
shown below.

In the first terminal, start the app from the repository root (see
[Run locally](#run-locally)):

```sh
python -m posturize.app
```

In the second terminal, start the tunnel:

```sh
cloudflared tunnel --url http://localhost:5000
```

For a standalone binary, use its path instead:

```sh
path/to/cloudflared tunnel --url http://localhost:5000
```

Open the `https://…trycloudflare.com` URL printed by `cloudflared` on your
phone, then allow camera access. The phone does not need to be on the same
Wi-Fi. Keep both terminals open while testing; the URL changes each time the
tunnel restarts. Stop the tunnel with **Ctrl+C** when finished.

The Quick Tunnel URL is public to anyone who has it, so do not share it.

## Frame processing

When you start the camera:

1. The browser captures a frame, scales it to at most 640 pixels wide, and
   encodes it as a JPEG.
2. It sends the JPEG through one open WebSocket to Flask, at up to about 30
   frames per second. It waits for Flask's acknowledgement before sending
   another frame, preventing a backlog.
3. Flask passes the bytes to
   [`posture_overlay.py`](./src/posturize/posture_detector/posture_overlay.py).
   MediaPipe tracks the ear, shoulder, and hip (side view) and returns JSON with
   the tracking readings. The browser draws them over the live video.
4. **Establish baseline** averages those readings for 15 seconds and stores them
   in the browser's `localStorage` under `posturize.postureBaseline.v1`.

JSON copies are also written under [`data/`](./data/) while the server is running:
`latest_tracking.json` (live metrics) and `posture_baseline.json` (after baseline). See
[`data/README.md`](./data/README.md).

Press **Stop** to close the camera and WebSocket. Frame data is not saved on the
server. Each frame must be no larger than 1 MB.

## Credits

Logo adapted from the [shrimp emoji](https://github.com/googlefonts/noto-emoji/blob/main/2D/svg/emoji_u1f990.svg) in [Noto Emoji](https://github.com/googlefonts/noto-emoji), © 2013 Google, licensed under [Apache 2.0](src/posturize/static/img/LICENSE-noto-emoji).
