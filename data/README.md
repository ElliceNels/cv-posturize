# Saved posture JSON

When the Flask app is running and the camera is on, tracking metrics are written here:

- **`latest_tracking.json`** — updated about every frame (no image data).
- **`posture_baseline.json`** — written when a baseline recording finishes. Recording a new baseline deletes the
  threshold file below, since the threshold was measured from the old baseline.
- **`posture_threshold.json`** — written when a threshold recording finishes.

These files are created on your machine when you use the app; they are ignored by git (see root `.gitignore`).