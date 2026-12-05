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
  const offsets = samples.map((s) => s.head_forward_offset);

  /** @param {keyof Points} key */
  const averagePoint = (key) => ({
    x: avg(samples.map((s) => s.points[key].x)),
    y: avg(samples.map((s) => s.points[key].y)),
  });

  return {
    capturedAt: new Date().toISOString(),
    sampleCount: samples.length,
    durationMs: BASELINE_DURATION_MS,
    head_forward_offset: avg(offsets),
    head_forward_spread: standardDeviation(offsets),
    points: { ear: averagePoint("ear"), shoulder: averagePoint("shoulder"), hip: averagePoint("hip") },
  };
}

/**
 * @param {Sample[]} samples
 * @param {Baseline} baseline
 * @returns {Threshold | null} `null` when the lean is too small to tell apart from upright wobble
 */
export function thresholdFrom(samples, baseline) {
  const change = avg(samples.map((s) => s.head_forward_offset)) - baseline.head_forward_offset;
  if (Math.abs(change) < MIN_LEAN_SPREADS * baseline.head_forward_spread) return null;

  return { capturedAt: new Date().toISOString(), head_forward_change: change };
}
