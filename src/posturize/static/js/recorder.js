const TICK_MS = 200;

/** @type {{ samples: Sample[], timerId: number } | null} */
let recording = null;

export const isRecording = () => recording !== null;

/** @param {Sample} sample Ignored unless a recording is running. */
export function addSample(sample) {
  recording?.samples.push(sample);
}

/**
 * @param {number} durationMs
 * @param {(progress: number, secondsLeft: number) => void} onProgress
 * @param {(samples: Sample[]) => void} onDone Gets every sample, possibly none.
 */
export function startRecording(durationMs, onProgress, onDone) {
  if (recording) return;

  const startedAt = Date.now();
  const timerId = window.setInterval(() => {
    const elapsed = Date.now() - startedAt;
    const progress = Math.min(1, elapsed / durationMs);
    const secondsLeft = Math.max(0, Math.ceil((durationMs - elapsed) / 1000));

    onProgress(progress, secondsLeft);

    if (elapsed >= durationMs) onDone(stopRecording());
  }, TICK_MS);

  recording = { samples: [], timerId };
}

/** @returns {Sample[]} Samples recorded so far. */
export function stopRecording() {
  if (!recording) return [];

  window.clearInterval(recording.timerId);
  const { samples } = recording;
  recording = null;
  return samples;
}
