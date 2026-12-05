// Shared types for the JS modules (type-checking only: browser never loads this).

type Point = { x: number; y: number };
type Points = { ear: Point; shoulder: Point; hip: Point };

type Sample = { points: Points; head_forward_offset: number };

type Baseline = {
  capturedAt: string;
  sampleCount: number;
  durationMs: number;
  head_forward_offset: number;
  head_forward_spread: number;
  points: Points;
};

type Threshold = { capturedAt: string; head_forward_change: number };

type FrameResult =
  | { tracking: false; frame_jpeg_base64: string }
  | { tracking: true; frame_jpeg_base64: string; points: Points; head_forward_offset: number };

type CameraHandlers = { onResult: (result: FrameResult) => void; onError: (message: string) => void };

type CameraState = "idle" | "pending" | "active" | "error";

type UiState = { camera: CameraState; recording: boolean; baseline: Baseline | null; threshold: Threshold | null };
