export const BASELINE_DURATION_MS = 15000;
export const THRESHOLD_DURATION_MS = 5000;

// A forward lean must exceed this many times the baseline's upright wobble to count.
const MIN_LEAN_SPREADS = 3;

/** @param {number[]} values */
const avg = (values) => values.reduce((a, b) => a + b, 0) / values.length;

/** @param {number[]} values */
function standardDeviation(values) {
  const mean = avg(values);
  return Math.sqrt(avg(values.map((v) => (v - mean) ** 2)));
}

/**
 * @param {Sample[]} samples
 * @returns {Baseline}
 */
export function baselineFrom(samples) {
  const angles = samples.map((s) => s.neck_angle);

  /** @param {keyof Points} key */
  const averagePoint = (key) => ({
    x: avg(samples.map((s) => s.points[key].x)),
    y: avg(samples.map((s) => s.points[key].y)),
  });

  return {
    capturedAt: new Date().toISOString(),
    sampleCount: samples.length,
    durationMs: BASELINE_DURATION_MS,
    neck_angle: avg(angles),
    neck_angle_spread: standardDeviation(angles),
    points: { ear: averagePoint("ear"), shoulder: averagePoint("shoulder"), hip: averagePoint("hip") },
  };
}

/**
 * @param {Sample[]} samples
 * @param {Baseline} baseline
 * @returns {Threshold | null} `null` when the head didn't lean forward clearly more than its upright wobble
 */
export function thresholdFrom(samples, baseline) {
  const change = avg(samples.map((s) => s.neck_angle)) - baseline.neck_angle;
  if (change < MIN_LEAN_SPREADS * baseline.neck_angle_spread) return null;

  return { capturedAt: new Date().toISOString(), neck_angle_change: change };
}

/**
 * @param {number | null} angle The current neck angle, or `null` when tracking is lost.
 * @param {Baseline | null} baseline
 * @param {Threshold | null} threshold
 * @returns {PostureStatus | null} `null` while tracking works but there's no baseline and threshold to compare against.
 */
export function postureStatus(angle, baseline, threshold) {
  if (angle === null) return "lost";
  if (!baseline || !threshold) return null;
  return angle - baseline.neck_angle >= threshold.neck_angle_change ? "forward" : "within";
}
