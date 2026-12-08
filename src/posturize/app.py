import json
from pathlib import Path
from typing import Final, Literal

from flask import Flask, jsonify, request
from flask.typing import ResponseReturnValue
from flask_sock import Sock
from simple_websocket import Server

MAX_SAMPLE_BYTES: Final = 4096
DATA_DIR: Final = Path(__file__).resolve().parents[2] / "data"

type CalibrationKind = Literal["baseline", "threshold"]
# A key every valid payload of that kind has.
REQUIRED_KEY: Final[dict[CalibrationKind, str]] = {
    "baseline": "neckAngle",
    "threshold": "neckAngleChange",
}

app = Flask(__name__)
app.config["SOCK_SERVER_OPTIONS"] = {"max_message_size": MAX_SAMPLE_BYTES}
sock = Sock(app)


@app.get("/")
def home() -> ResponseReturnValue:
    # Built by Vite from web/index.html.
    return app.send_static_file("dist/index.html")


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


@sock.route("/ws/tracking")
def receive_tracking(ws: Server) -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    while (sample := ws.receive()) is not None:
        if isinstance(sample, str):
            (DATA_DIR / "latest_tracking.json").write_text(sample, encoding="utf-8")


if __name__ == "__main__":
    app.run()
