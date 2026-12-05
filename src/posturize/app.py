import json
from pathlib import Path

from flask import Flask, jsonify, render_template, request
from flask_sock import Sock

from posturize.posture_detector.posture_overlay import process_frame

MAX_FRAME_BYTES = 1024 * 1024
DATA_DIR = Path(__file__).resolve().parents[2] / "data"

app = Flask(__name__)
app.config["SOCK_SERVER_OPTIONS"] = {"max_message_size": MAX_FRAME_BYTES}
sock = Sock(app)


@app.get("/")
def home():
    return render_template("index.html")


@app.post("/api/baseline")
def save_baseline():
    baseline = request.get_json(silent=True)
    if not isinstance(baseline, dict) or "points" not in baseline:
        return jsonify({"error": "Invalid baseline payload."}), 400

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    (DATA_DIR / "posture_baseline.json").write_text(
        json.dumps(baseline, indent=2),
        encoding="utf-8",
    )
    return "", 204


def _write_latest_tracking(response_json: str) -> None:
    payload = json.loads(response_json)
    payload.pop("frame_jpeg_base64", None)
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    (DATA_DIR / "latest_tracking.json").write_text(
        json.dumps(payload, indent=2),
        encoding="utf-8",
    )


@sock.route("/ws/frames")
def receive_frames(ws):
    while True:
        frame_data = ws.receive()
        if frame_data is None:
            return
        if not isinstance(frame_data, bytes) or not 0 < len(frame_data) <= MAX_FRAME_BYTES:
            ws.close()
            return

        try:
            response = process_frame(frame_data)
        except ValueError as error:
            app.logger.warning("Rejected an undecodable camera frame: %s", error)
            ws.close()
            return

        try:
            _write_latest_tracking(response)
        except json.JSONDecodeError:
            app.logger.warning("Could not write tracking JSON to data/latest_tracking.json.")

        del frame_data
        ws.send(response)


if __name__ == "__main__":
    app.run()
