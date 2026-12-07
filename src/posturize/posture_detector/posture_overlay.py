import base64
import json
import math
import urllib.request
from pathlib import Path
from typing import Any

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks.python import vision
from numpy.typing import NDArray
from platformdirs import user_cache_path

_MODEL_DIR = user_cache_path("posturize", appauthor=False)
_MODEL_FILE = _MODEL_DIR / "pose_landmarker_lite.task"
_MODEL_URL = (
    "https://storage.googleapis.com/mediapipe-models/pose_landmarker/"
    "pose_landmarker_lite/float16/1/pose_landmarker_lite.task"
)

# BlazePose landmark indices (same numbering as the legacy Solutions API).
_NOSE = 0
_LEFT_EAR = 7
_RIGHT_EAR = 8
_LEFT_SHOULDER = 11
_RIGHT_SHOULDER = 12
_LEFT_HIP = 23
_RIGHT_HIP = 24

_pose_landmarker: vision.PoseLandmarker | None = None
_video_timestamp_ms = 0

# Ignore landmarks with visibility/presence below this (0 = hidden, 1 = confident).
_MIN_VISIBILITY = 0.5
# BGR tuples for cv2 drawing on the camera frame.
_COLOR_EAR = (80, 200, 255)       # yellow — ear dot
_COLOR_SHOULDER = (90, 220, 120)  # green — shoulder dot
_COLOR_HIP = (120, 160, 255)      # red — hip dot
_COLOR_LINE = (60, 200, 160)      # lime — lines connecting ear → shoulder → hip
_COLOR_LOST = (100, 100, 220)     # red — "tracking lost" message


def _ensure_model() -> Path:
    if _MODEL_FILE.is_file():
        return _MODEL_FILE

    _MODEL_DIR.mkdir(parents=True, exist_ok=True)
    urllib.request.urlretrieve(_MODEL_URL, _MODEL_FILE)
    return _MODEL_FILE


def _get_pose_landmarker() -> vision.PoseLandmarker:
    global _pose_landmarker
    if _pose_landmarker is None:
        options = vision.PoseLandmarkerOptions(
            base_options=mp.tasks.BaseOptions(model_asset_path=str(_ensure_model())),
            running_mode=vision.RunningMode.VIDEO,
            num_poses=1,
            # 0.5 = only accept results the model is at least ~50% sure about (reduces jitter/false poses).
            min_pose_detection_confidence=0.5,  # first frame / re-acquire person in view
            min_pose_presence_confidence=0.5,   # landmark belongs to a real body, not background
            min_tracking_confidence=0.5,          # keep tracking across video frames
        )
        _pose_landmarker = vision.PoseLandmarker.create_from_options(options)
    return _pose_landmarker


def _landmark_score(landmark: Any) -> float:
    visibility = getattr(landmark, "visibility", None)
    if visibility is not None:
        return float(visibility)
    presence = getattr(landmark, "presence", None)
    if presence is not None:
        return float(presence)
    return 1.0


def _landmark_xy(landmarks: list[Any], index: int) -> tuple[float, float, float]:
    landmark = landmarks[index]
    return landmark.x, landmark.y, _landmark_score(landmark)


def _side_points(landmarks: list[Any], width: int, height: int) -> dict[str, Any] | None:
    """
    This function uses the landmarks to calculate the points for the left and right sides of the body.
    It returns the points for the left or right, depending which is more visible.
    """
    left_vis = (
        _landmark_xy(landmarks, _LEFT_EAR)[2],
        _landmark_xy(landmarks, _LEFT_SHOULDER)[2],
        _landmark_xy(landmarks, _LEFT_HIP)[2],
    )
    right_vis = (
        _landmark_xy(landmarks, _RIGHT_EAR)[2],
        _landmark_xy(landmarks, _RIGHT_SHOULDER)[2],
        _landmark_xy(landmarks, _RIGHT_HIP)[2],
    )
    left_score = min(left_vis)
    right_score = min(right_vis)

    if max(left_score, right_score) < _MIN_VISIBILITY:
        return None

    if left_score >= right_score:
        indices = (_LEFT_EAR, _LEFT_SHOULDER, _LEFT_HIP)
    else:
        indices = (_RIGHT_EAR, _RIGHT_SHOULDER, _RIGHT_HIP)

    ear_x, ear_y, ear_vis = _landmark_xy(landmarks, indices[0])
    shoulder_x, shoulder_y, shoulder_vis = _landmark_xy(landmarks, indices[1])
    hip_x, hip_y, hip_vis = _landmark_xy(landmarks, indices[2])

    if min(ear_vis, shoulder_vis, hip_vis) < _MIN_VISIBILITY:
        return None

    # Forward is the way the nose points, so this works whichever way the user faces the camera.
    facing = 1 if landmarks[_NOSE].x >= ear_x else -1
    # Landmarks are fractions of the frame's width and height; convert to pixels so the angle is true.
    ear_beyond_shoulder_px = (ear_x - shoulder_x) * width * facing
    ear_above_shoulder_px = (shoulder_y - ear_y) * height

    return {
        "ear": {"x": ear_x, "y": ear_y},
        "shoulder": {"x": shoulder_x, "y": shoulder_y},
        "hip": {"x": hip_x, "y": hip_y},
        # Degrees the shoulder-to-ear line leans forward from vertical (negative = leans back).
        "neck_angle": math.degrees(math.atan2(ear_beyond_shoulder_px, ear_above_shoulder_px)),
    }


def _draw_tracking(frame: NDArray[np.uint8], points: dict[str, dict[str, float]]) -> None:
    """
    This function draws the tracking points on the frame.
    """
    height, width = frame.shape[:2]

    def to_px(point: dict[str, float]) -> tuple[int, int]:
        return int(point["x"] * width), int(point["y"] * height)

    ear_px = to_px(points["ear"])
    shoulder_px = to_px(points["shoulder"])
    hip_px = to_px(points["hip"])

    cv2.line(frame, ear_px, shoulder_px, _COLOR_LINE, 3, cv2.LINE_AA)
    cv2.line(frame, shoulder_px, hip_px, _COLOR_LINE, 3, cv2.LINE_AA)

    for center, color in (
        (ear_px, _COLOR_EAR),
        (shoulder_px, _COLOR_SHOULDER),
        (hip_px, _COLOR_HIP),
    ):
        cv2.circle(frame, center, 7, color, -1, cv2.LINE_AA)
        cv2.circle(frame, center, 9, (255, 255, 255), 1, cv2.LINE_AA)


def process_frame(frame_data: bytes) -> str:
    """
    This function processes the frame data and returns the payload.
    """
    global _video_timestamp_ms

    encoded_frame = np.frombuffer(frame_data, dtype=np.uint8)
    frame = cv2.imdecode(encoded_frame, cv2.IMREAD_COLOR)

    if frame is None:
        raise ValueError("Frame data could not be decoded as an image.")

    height, width = frame.shape[:2]
    rgb_frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
    mp_image = mp.Image(
        image_format=mp.ImageFormat.SRGB,
        data=np.ascontiguousarray(rgb_frame),
    )

    _video_timestamp_ms += 100
    result = _get_pose_landmarker().detect_for_video(mp_image, _video_timestamp_ms)

    payload: dict[str, Any] = {"tracking": False}

    if result.pose_landmarks:
        points = _side_points(result.pose_landmarks[0], width, height)
        if points is not None:
            _draw_tracking(frame, points)
            payload = {
                "tracking": True,
                "points": {
                    "ear": points["ear"],
                    "shoulder": points["shoulder"],
                    "hip": points["hip"],
                },
                "neck_angle": points["neck_angle"],
            }

    # Match the mirrored webcam preview in the browser (see styles.css on #camera-preview).
    frame = cv2.flip(frame, 1)

    if not payload["tracking"]:
        cv2.putText(
            frame,
            "Tracking lost — use a side view",
            (16, 32),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.7,
            _COLOR_LOST,
            2,
            cv2.LINE_AA,
        )

    ok, encoded_overlay = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), 75])
    if not ok:
        raise ValueError("Processed frame could not be encoded as JPEG.")

    payload["frame_jpeg_base64"] = base64.b64encode(encoded_overlay.tobytes()).decode("ascii")
    return json.dumps(payload)