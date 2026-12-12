export type Point = { x: number; y: number };
export type Points = Record<"ear" | "shoulder" | "hip", Point>;
/** Angles in degrees forward of vertical (negative = back): ear from shoulder, and shoulder from hip. */
export type Sample = { points: Points; neckAngle: number; trunkAngle: number };
export type Baseline = { neckAngle: number; neckAngleSpread: number; trunkAngle: number };
export type Threshold = { neckAngleChange: number };
export type CalibrationKind = "baseline" | "threshold";

/** "upright" and "hunched" judge posture on its own, before or while recording a baseline; the rest compare with it. */
export type PostureStatus = "upright" | "hunched" | "within" | "forward" | "leaning" | "lost";

// A forward lean must be this many times bigger than the baseline's spread (its upright wobble) to count.
const MIN_LEAN_VS_SPREAD = 3;

// Loose limits for sitting upright. BlazePose's shoulder point is the shoulder joint, in front of the spine, so even
// good posture puts the ear well ahead of it; a trunk leaning back against the chair is fine.
const MAX_UPRIGHT_NECK_ANGLE = 35;
const MAX_UPRIGHT_TRUNK_ANGLE = 10;

// Leaning the trunk this much further forward than in the baseline counts as leaning forward.
const MAX_TRUNK_ANGLE_CHANGE = 15;

const average = (values: number[]): number => values.reduce((a, b) => a + b, 0) / values.length;

function standardDeviation(values: number[]): number {
  const mean = average(values);
  return Math.sqrt(average(values.map((v) => (v - mean) ** 2)));
}

const isUpright = ({ neckAngle, trunkAngle }: Pick<Sample, "neckAngle" | "trunkAngle">): boolean =>
  neckAngle <= MAX_UPRIGHT_NECK_ANGLE && trunkAngle <= MAX_UPRIGHT_TRUNK_ANGLE;

/** @returns `null` when the posture wasn't upright, as a baseline must be. */
export function computeBaseline(samples: Sample[]): Baseline | null {
  const neckAngles = samples.map((s) => s.neckAngle);
  const baseline = {
    neckAngle: average(neckAngles),
    neckAngleSpread: standardDeviation(neckAngles),
    trunkAngle: average(samples.map((s) => s.trunkAngle)),
  };
  return isUpright(baseline) ? baseline : null;
}

/** @returns `null` when the head didn't lean forward clearly more than its upright wobble. */
export function computeThreshold(samples: Sample[], baseline: Baseline): Threshold | null {
  const change = average(samples.map((s) => s.neckAngle)) - baseline.neckAngle;
  if (change < MIN_LEAN_VS_SPREAD * baseline.neckAngleSpread) return null;

  return { neckAngleChange: change };
}

/**
 * @param sample `null` when tracking is lost.
 * @param recordingBaseline Judges posture on its own, as while there's no baseline.
 * @returns `null` while there's no threshold to compare the neck against and the trunk is fine.
 */
export function classifyPosture(
  sample: Sample | null,
  baseline: Baseline | null,
  threshold: Threshold | null,
  recordingBaseline: boolean,
): PostureStatus | null {
  if (!sample) return "lost";
  if (!baseline || recordingBaseline) return isUpright(sample) ? "upright" : "hunched";
  if (sample.trunkAngle - baseline.trunkAngle >= MAX_TRUNK_ANGLE_CHANGE) return "leaning";
  if (!threshold) return null;
  return sample.neckAngle - baseline.neckAngle >= threshold.neckAngleChange ? "forward" : "within";
}
