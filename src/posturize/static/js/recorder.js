const TICK_MS = 200;

/** @type {{ samples: Sample[], timerId: number, startsAt: number } | null} */
let recording = null;

export const isRecording = () => recording !== null;

/** @param {Sample} sample Ignored unless a recording is running and past its lead-in. */
export function addSample(sample) {
  if (recording && Date.now() >= recording.startsAt) recording.samples.push(sample);
}

/**
 * @param {number} durationMs
 * @param {number} leadInMs Time to get into position before samples count.
 * @param {(elapsedMs: number) => void} onProgress Negative during the lead-in.
 * @param {(samples: Sample[]) => void} onDone Gets every sample, possibly none.
 */
export function startRecording(durationMs, leadInMs, onProgress, onDone) {
  if (recording) return;

  const startsAt = Date.now() + leadInMs;
  const timerId = window.setInterval(() => {
    const elapsed = Date.now() - startsAt;
    onProgress(elapsed);
    if (elapsed >= durationMs) onDone(stopRecording());
  }, TICK_MS);

  recording = { samples: [], timerId, startsAt };
}

/** @returns {Sample[]} Samples recorded so far. */
export function stopRecording() {
  if (!recording) return [];

  window.clearInterval(recording.timerId);
  const { samples } = recording;
  recording = null;
  return samples;
}
