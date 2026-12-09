// Timings, in milliseconds.

/** How long to sit upright while recording the baseline. */
export const BASELINE_DURATION_MS = 5_000;

/** How long to hold the forward lean while recording the threshold. */
export const THRESHOLD_DURATION_MS = 5_000;

/** Time to get into position after clicking, before a recording starts counting. */
export const LEAD_IN_MS = 3_000;

/** How often the recording progress bar updates. */
export const RECORDING_TICK_MS = 100;

/** How long a new posture status must last before the label shows it, so the label doesn't flicker. */
export const STATUS_HOLD_MS = 1_000;

/** How long the head must stay forward before the reminder beeps, and how often it beeps again after that. */
export const REMINDER_AFTER_MS = 5_000;
