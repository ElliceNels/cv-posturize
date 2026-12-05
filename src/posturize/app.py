import json
from pathlib import Path
from typing import Final, Literal

from flask import Flask, jsonify, render_template, request
from flask.typing import ResponseReturnValue
from flask_sock import Sock

from posturize.posture_detector.posture_overlay import process_frame

MAX_FRAME_BYTES: Final = 1024 * 1024
DATA_DIR: Final = Path(__file__).resolve().parents[2] / "data"

type CalibrationKind = Literal["baseline", "threshold"]
# A key every valid payload of that kind has.
REQUIRED_KEY: Final[dict[CalibrationKind, str]] = {
    "baseline": "points",
    "threshold": "head_forward_change",
}

app = Flask(__name__)
app.config["SOCK_SERVER_OPTIONS"] = {"max_message_size": MAX_FRAME_BYTES}
sock = Sock(app)


@app.get("/")
def home():
    return render_template("index.html")


@app.post("/api/<any(baseline, threshold):kind>")
def save_calibration(kind: CalibrationKind) -> ResponseReturnValue:
    calibration = request.get_json(silent=True)

    if not isinstance(calibration, dict) or REQUIRED_KEY[kind] not in calibration:
        return jsonify({"error": f"Invalid {kind} payload."}), 400

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    out_dir = DATA_DIR / f"posture_{kind}.json"

    txt = json.dumps(calibration, indent=2)
    out_dir.write_text(txt, encoding="utf-8")

    if kind == "baseline":
        # A threshold is measured from the old baseline, so it's meaningless against the new one.
        (DATA_DIR / "posture_threshold.json").unlink(missing_ok=True)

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
