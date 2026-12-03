# cv-posturize

A small Flask web app for the Posturize posture-check project. The current version
provides a browser camera preview; posture detection and recalibration will be
added separately.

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

## View on a phone with Cloudflare Quick Tunnel

Cloudflare Quick Tunnels provide a temporary HTTPS URL without requiring an
account or domain. Install `cloudflared` using the
[official Windows download](https://developers.cloudflare.com/tunnel/downloads/),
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
   OpenCV decodes them into an image array, and the module prints the frame's
   dimensions and data type in the laptop's terminal.
4. Flask acknowledges the frame. The image data is then discarded; it is not
   saved to disk or kept between frames. Each frame must be no larger than 1 MB.

Press **Stop** to close the camera and WebSocket. This currently verifies that
frames reach OpenCV; posture detection and drawing an overlay are not implemented
yet.