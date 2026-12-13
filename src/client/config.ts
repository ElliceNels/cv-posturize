/** Timings, in milliseconds. */

export const BASELINE_DURATION_MS = 5_000;
export const THRESHOLD_DURATION_MS = 5_000;

/** Time to get into position after clicking, before recording starts counting. */
export const LEAD_IN_MS = 3_000;

/** How often recording progress bar updates. */
export const RECORDING_TICK_MS = 100;

/** How long tracking must be lost/found before label says so (stops flicker). */
export const STATUS_HOLD_MS = 1_000;

/** How long posture must stay poor before reminder beeps, & how often it beeps again after. */
export const REMINDER_AFTER_MS = 5_000;
