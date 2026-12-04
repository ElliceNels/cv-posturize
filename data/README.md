# Saved posture JSON

When the Flask app is running and the camera is on, tracking metrics are written here:

- **`latest_tracking.json`** — updated about every frame (no image data).
- **`posture_baseline.json`** — written when you click **Establish baseline** and the 15s capture finishes.

These files are created on your machine when you use the app; they are ignored by git (see root `.gitignore`).