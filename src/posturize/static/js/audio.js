const BEEP_FREQUENCY_HZ = 1448;
const BEEP_GAIN = 1.5;
const BEEP_END_GAIN = 0.01;
const BEEP_DURATION_S = 1;

/** @type {AudioContext | null} */
let ctx = null;

export function preparePostureReminderAudio() {
  if (!window.AudioContext) {
    window.alert("This browser does not support audible reminders.");
    return;
  }

  try {
    if (!ctx) ctx = new window.AudioContext();

    if (ctx.state !== "running") {
      ctx.resume().catch(() => {
        window.alert("Could not enable audio reminders in this browser.");
      });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    window.alert(`Could not enable audio reminders: ${message}`);
  }
}

export function playPostureReminder() {
  if (!ctx || ctx.state !== "running") {
    window.alert("Reminder audio is unavailable. Start the camera and try again.");
    return;
  }

  const now = ctx.currentTime;
  const oscillator = ctx.createOscillator();
  const volume = ctx.createGain();

  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(BEEP_FREQUENCY_HZ, now);
  volume.gain.setValueAtTime(BEEP_GAIN, now);
  volume.gain.exponentialRampToValueAtTime(BEEP_END_GAIN, now + BEEP_DURATION_S);
  oscillator.connect(volume);
  volume.connect(ctx.destination);
  oscillator.start(now);
  oscillator.stop(now + BEEP_DURATION_S);
}

/**
 * Play a short beep `delay` seconds from now. Silent until Start camera has enabled audio.
 *
 * @param {number} frequency
 * @param {number} seconds
 * @param {number} [delay]
 */
function playTone(frequency, seconds, delay = 0) {
  if (!ctx || ctx.state !== "running") return;
  const start = ctx.currentTime + delay;
  const oscillator = ctx.createOscillator();
  const volume = ctx.createGain();
  oscillator.frequency.value = frequency;
  volume.gain.setValueAtTime(0.5, start);
  volume.gain.exponentialRampToValueAtTime(0.01, start + seconds);
  oscillator.connect(volume).connect(ctx.destination);
  oscillator.start(start);
  oscillator.stop(start + seconds);
}

/** @param {number} seconds Tick once a second, then a higher beep when time is up. */
export function playCountdown(seconds) {
  for (let i = 0; i < seconds; i++) playTone(660, 0.08, i);
  playTone(990, 0.2, seconds);
}

export function playSuccess() {
  playTone(660, 0.12);
  playTone(990, 0.25, 0.12);
}

export const playFailure = () => playTone(220, 0.4);
