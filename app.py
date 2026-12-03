from flask import Flask, render_template
from flask_sock import Sock

from posture_detector.posture_overlay import process_frame

MAX_FRAME_BYTES = 1024 * 1024

app = Flask(__name__)
app.config["SOCK_SERVER_OPTIONS"] = {"max_message_size": MAX_FRAME_BYTES}
sock = Sock(app)


@app.get("/")
def home():
    return render_template("index.html")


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
            process_frame(frame_data)
        except ValueError as error:
            app.logger.warning("Rejected an undecodable camera frame: %s", error)
            ws.close()
            return

        del frame_data
        ws.send("received")


if __name__ == "__main__":
    app.run()
