// Shared types for the JS modules (type-checking only: browser never loads this).

type Point = { x: number; y: number };
type Points = { ear: Point; shoulder: Point; hip: Point };

type Sample = { points: Points; neck_angle: number };

type Baseline = {
  capturedAt: string;
  sampleCount: number;
  durationMs: number;
  neck_angle: number;
  neck_angle_spread: number;
  points: Points;
};

type Threshold = { capturedAt: string; neck_angle_change: number };

type PostureStatus = "within" | "forward" | "lost";

type FrameResult =
  | { tracking: false }
  | { tracking: true; points: Points; neck_angle: number };

type CameraHandlers = { onResult: (result: FrameResult) => void; onError: (message: string) => void };

type CameraState = "idle" | "pending" | "active" | "error";

type UiState = { camera: CameraState; recording: boolean; baseline: Baseline | null; threshold: Threshold | null };
