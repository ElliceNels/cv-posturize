/** Posture maths: baseline, threshold & status sample's neck & trunk angles give. */

export type Point = { x: number; y: number };
export type Points = Record<"ear" | "shoulder" | "hip", Point>;

/**
 * `neckAngle`: how far ear is ahead of shoulder. `trunkAngle`: how far shoulder is ahead of hip. Both
 * in degrees forward of vertical (negative = back).
 */
export type Sample = { points: Points; neckAngle: number; trunkAngle: number };
export type Baseline = { neckAngle: number; neckAngleSpread: number; trunkAngle: number };
export type Threshold = { neckAngleChange: number };
export type CalibrationKind = "baseline" | "threshold";

/**
 * - `upright` / `hunched`: posture judged on its own (no baseline yet, or new one being recorded).
 * - `within` / `forward` / `leaning`: vs. baseline: head within threshold, head too far forward, or whole upper
 *   body leaning forward.
 * - `lost`: no one side-on in view.
 */
export type PostureStatus = "upright" | "hunched" | "within" | "forward" | "leaning" | "lost";

// Forward lean must be this many times baseline's spread (its upright wobble) to count.
const MIN_LEAN_VS_SPREAD = 3;

// Loose limits for sitting upright. BlazePose's shoulder point is the joint (in front of spine), so even good
// posture puts ear well ahead of it; trunk leaning back against chair is fine.
const MAX_UPRIGHT_NECK_DEG = 35;
const MAX_UPRIGHT_TRUNK_DEG = 10;

// Trunk leaning this much further forward than in baseline counts as leaning forward.
const MAX_TRUNK_CHANGE_DEG = 15;

// Once past limit, angle must drop this far below it to count as back (stops flicker while sitting right at it).
const HYSTERESIS_DEG = 2;

const average = (values: number[]): number => values.reduce((a, b) => a + b, 0) / values.length;

function standardDeviation(values: number[]): number {
    const mean = average(values);
    return Math.sqrt(average(values.map((v) => (v - mean) ** 2)));
}

/** @param wasPast Whether `value` was already past `limit` (must then drop further to count as back). */
const isPast = (value: number, limit: number, wasPast: boolean): boolean =>
    value >= limit - (wasPast ? HYSTERESIS_DEG : 0);

const isHunched = ({ neckAngle, trunkAngle }: Pick<Sample, "neckAngle" | "trunkAngle">, wasHunched: boolean) =>
    isPast(neckAngle, MAX_UPRIGHT_NECK_DEG, wasHunched) || isPast(trunkAngle, MAX_UPRIGHT_TRUNK_DEG, wasHunched);

/** @returns `null` if posture wasn't upright (baseline must be). */
export function computeBaseline(samples: Sample[]): Baseline | null {
    const neckAngles = samples.map((s) => s.neckAngle);

    const baseline = {
        neckAngle: average(neckAngles),
        neckAngleSpread: standardDeviation(neckAngles),
        trunkAngle: average(samples.map((s) => s.trunkAngle)),
    };

    return isHunched(baseline, false) ? null : baseline;
}

/** @returns `null` if head didn't lean forward clearly more than its upright wobble. */
export function computeThreshold(samples: Sample[], baseline: Baseline): Threshold | null {
    const change = average(samples.map((s) => s.neckAngle)) - baseline.neckAngle;
    if (change < MIN_LEAN_VS_SPREAD * baseline.neckAngleSpread) return null;

    return { neckAngleChange: change };
}

/**
 * Posture status of one sample.
 *
 * @param sample `null` when tracking is lost.
 * @param baseline `null` judges posture on its own.
 * @param previous Status showing now (harder to leave than to enter).
 * @returns `null` while there's no threshold to compare neck against & trunk is fine.
 */
export function classifyPosture(
    sample: Sample | null,
    baseline: Baseline | null,
    threshold: Threshold | null,
    previous: PostureStatus | null,
): PostureStatus | null {
    if (!sample) return "lost";

    if (!baseline) return isHunched(sample, previous === "hunched") ? "hunched" : "upright";

    const trunkChange = sample.trunkAngle - baseline.trunkAngle;
    if (isPast(trunkChange, MAX_TRUNK_CHANGE_DEG, previous === "leaning")) return "leaning";

    if (!threshold) return null;

    const neckChange = sample.neckAngle - baseline.neckAngle;
    return isPast(neckChange, threshold.neckAngleChange, previous === "forward") ? "forward" : "within";
}
