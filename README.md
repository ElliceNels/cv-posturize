# cv-posturize

A small Flask web app for the Posturize posture-check project: live camera
tracking (ear, shoulder, hip) and a personal posture baseline.

## Run locally

From the repository root, create and activate a virtual environment, then install
the app dependencies:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python app.py
```

Open <http://localhost:5000> in a browser and choose **Start camera**.
The browser will ask for camera permission. Camera access uses the browser's
`getUserMedia` API and works on `localhost` for development.

On first run, MediaPipe downloads `pose_landmarker_lite.task` into `posture_detector/`.

## View on a phone with Cloudflare Quick Tunnel

Cloudflare Quick Tunnels provide a temporary HTTPS URL without requiring an
account or domain. Install `cloudflared` using the
[official Windows download](https://developers.cloudflare.com/cloudflare/tunnel/downloads/),
then open two PowerShell windows. The 64-bit MSI installer adds the command to
PATH; if you use the standalone executable, run it by its full path as shown
below.

In the first window, start Flask from the repository root:

```powershell
.\.venv\Scripts\python.exe app.py
```

In the second window, start the tunnel:

```powershell
cloudflared tunnel --url http://localhost:5000
```

For a standalone executable saved in Downloads, use its path instead:

```powershell
&
"path/to/cloudflare/exe/file.exe" tunnel --url http://localhost:5000
```

Open the `https://…trycloudflare.com` URL printed by `cloudflared` on your
phone, then allow camera access. The phone does not need to be on the same
Wi-Fi. Keep both windows open while testing; the URL changes each time the
tunnel restarts. Stop the tunnel with **Ctrl+C** when finished.

The Quick Tunnel URL is public to anyone who has it, so do not share it.

## Frame processing

When you start the camera:

1. The browser captures a frame, scales it to at most 640 pixels wide, and
   encodes it as a JPEG.
2. It sends the JPEG through one open WebSocket to Flask, at up to about 10
   frames per second. It waits for Flask's acknowledgement before sending
   another frame, preventing a backlog.
3. Flask passes the bytes to
   [`posture_detector/posture_overlay.py`](./posture_detector/posture_overlay.py).
   MediaPipe tracks the ear, shoulder, and hip (side view), draws an overlay, and
   returns JSON with tracking readings plus a JPEG for the preview.
4. **Establish baseline** averages those readings for 15 seconds and stores them
   in the browser's `localStorage` under `posturize.postureBaseline.v1`.

JSON copies are also written under [`data/`](./data/) while the server is running:
`latest_tracking.json` (live metrics) and `posture_baseline.json` (after baseline). See
[`data/README.md`](./data/README.md).

Press **Stop** to close the camera and WebSocket. Frame data is not saved on the
server. Each frame must be no larger than 1 MB.