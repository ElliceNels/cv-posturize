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

// Once an angle passes a limit, it must drop this far below it to count as back, so the status doesn't flicker while
// sitting right at a limit.
const HYSTERESIS_DEGREES = 2;

const average = (values: number[]): number => values.reduce((a, b) => a + b, 0) / values.length;

function standardDeviation(values: number[]): number {
  const mean = average(values);
  return Math.sqrt(average(values.map((v) => (v - mean) ** 2)));
}

/** @param wasPast Whether `value` was already past `limit`, so it must drop further to count as back. */
const isPast = (value: number, limit: number, wasPast: boolean): boolean =>
  value >= limit - (wasPast ? HYSTERESIS_DEGREES : 0);

const isHunched = ({ neckAngle, trunkAngle }: Pick<Sample, "neckAngle" | "trunkAngle">, wasHunched: boolean) =>
  isPast(neckAngle, MAX_UPRIGHT_NECK_ANGLE, wasHunched) || isPast(trunkAngle, MAX_UPRIGHT_TRUNK_ANGLE, wasHunched);

/** @returns `null` when the posture wasn't upright, as a baseline must be. */
export function computeBaseline(samples: Sample[]): Baseline | null {
  const neckAngles = samples.map((s) => s.neckAngle);
  const baseline = {
    neckAngle: average(neckAngles),
    neckAngleSpread: standardDeviation(neckAngles),
    trunkAngle: average(samples.map((s) => s.trunkAngle)),
  };
  return isHunched(baseline, false) ? null : baseline;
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
 * @param previous The status showing now, which is harder to leave than to enter.
 * @returns `null` while there's no threshold to compare the neck against and the trunk is fine.
 */
export function classifyPosture(
  sample: Sample | null,
  baseline: Baseline | null,
  threshold: Threshold | null,
  recordingBaseline: boolean,
  previous: PostureStatus | null,
): PostureStatus | null {
  if (!sample) return "lost";
  if (!baseline || recordingBaseline) return isHunched(sample, previous === "hunched") ? "hunched" : "upright";

  const trunkChange = sample.trunkAngle - baseline.trunkAngle;
  if (isPast(trunkChange, MAX_TRUNK_ANGLE_CHANGE, previous === "leaning")) return "leaning";
  if (!threshold) return null;

  const neckChange = sample.neckAngle - baseline.neckAngle;
  return isPast(neckChange, threshold.neckAngleChange, previous === "forward") ? "forward" : "within";
}
