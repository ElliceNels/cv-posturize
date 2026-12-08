export type Point = { x: number; y: number };
export type Points = Record<"ear" | "shoulder" | "hip", Point>;
export type Sample = { points: Points; neckAngle: number };
export type Baseline = { neckAngle: number; neckAngleSpread: number };
export type Threshold = { neckAngleChange: number };

export type PostureStatus = "within" | "forward" | "lost";

export const BASELINE_DURATION_MS = 15000;
export const THRESHOLD_DURATION_MS = 5000;

// A forward lean must be this many times bigger than the baseline's spread (its upright wobble) to count.
const MIN_LEAN_VS_SPREAD = 3;

const average = (values: number[]): number => values.reduce((a, b) => a + b, 0) / values.length;

function standardDeviation(values: number[]): number {
  const mean = average(values);
  return Math.sqrt(average(values.map((v) => (v - mean) ** 2)));
}

export function computeBaseline(samples: Sample[]): Baseline {
  const angles = samples.map((s) => s.neckAngle);
  return { neckAngle: average(angles), neckAngleSpread: standardDeviation(angles) };
}

/** @returns `null` when the head didn't lean forward clearly more than its upright wobble. */
export function computeThreshold(samples: Sample[], baseline: Baseline): Threshold | null {
  const change = average(samples.map((s) => s.neckAngle)) - baseline.neckAngle;
  if (change < MIN_LEAN_VS_SPREAD * baseline.neckAngleSpread) return null;

  return { neckAngleChange: change };
}

/**
 * @param angle The current neck angle, or `null` when tracking is lost.
 * @returns `null` while tracking works but there's no baseline and threshold to compare against.
 */
export function classifyPosture(
  angle: number | null,
  baseline: Baseline | null,
  threshold: Threshold | null,
): PostureStatus | null {
  if (angle === null) return "lost";
  if (!baseline || !threshold) return null;
  return angle - baseline.neckAngle >= threshold.neckAngleChange ? "forward" : "within";
}
