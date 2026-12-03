import cv2
import numpy as np
from numpy.typing import NDArray


def process_frame(frame_data: bytes) -> NDArray[np.uint8]:
    encoded_frame = np.frombuffer(frame_data, dtype=np.uint8)
    frame = cv2.imdecode(encoded_frame, cv2.IMREAD_COLOR)

    if frame is None:
        raise ValueError("Frame data could not be decoded as an image.")

    print(f"Frame received: shape={frame.shape}, dtype={frame.dtype}", flush=True)