let ctx: AudioContext | null = null;

/** Browsers only allow sound after a user action, so call this from a click. */
export function enableAudio(): void {
  ctx ??= new AudioContext();
  void ctx.resume();
}

export const playPostureReminder = (): void => playTone(1448, 1, { gain: 1.5 });

/** Play a beep `delay` seconds from now. Silent until a click has enabled audio. */
function playTone(frequency: number, seconds: number, { delay = 0, gain = 0.5 } = {}): void {
  // A context still resuming holds its beeps until it runs.
  if (!ctx) return;

  const start = ctx.currentTime + delay;
  const oscillator = ctx.createOscillator();
  const volume = ctx.createGain();

  oscillator.frequency.value = frequency;
  volume.gain.setValueAtTime(gain, start);
  volume.gain.exponentialRampToValueAtTime(0.01, start + seconds);
  oscillator.connect(volume).connect(ctx.destination);
  oscillator.start(start);
  oscillator.stop(start + seconds);
}

/** Tick once a second, then a higher beep when time is up. */
export function playCountdown(seconds: number): void {
  for (let i = 0; i < seconds; i++) playTone(660, 0.08, { delay: i });
  playTone(990, 0.2, { delay: seconds });
}

export function playSuccess(): void {
  playTone(660, 0.12);
  playTone(990, 0.25, { delay: 0.12 });
}

export const playFailure = (): void => playTone(220, 0.4);
