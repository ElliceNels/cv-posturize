import json
import math
import urllib.request
from pathlib import Path
from typing import Any

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks.python import vision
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
            payload = {
                "tracking": True,
                "points": {
                    "ear": points["ear"],
                    "shoulder": points["shoulder"],
                    "hip": points["hip"],
                },
                "neck_angle": points["neck_angle"],
            }

    return json.dumps(payload)
