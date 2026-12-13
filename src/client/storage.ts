import type { Baseline, CalibrationKind, Sample, Threshold } from "./posture";

// Calibrations live only in the page, so a reload starts fresh: a baseline only fits the camera position it was
// recorded at. The server keeps a copy of the latest of each in data/.

export const saveBaseline = (baseline: Baseline) => saveServerCopy("baseline", baseline);
export const saveThreshold = (threshold: Threshold) => saveServerCopy("threshold", threshold);

/** Keep a copy in data/posture_<kind>.json on the server. */
function saveServerCopy(kind: CalibrationKind, value: Baseline | Threshold): void {
  fetch(`/api/${kind}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value),
  })
    .then((response) => response.ok)
    .catch(() => false)
    .then((saved) => {
      if (!saved) window.alert(`The ${kind} is set, but the server couldn't save its copy.`);
    });
}

const trackingSocket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/tracking`);

/** Keep the latest sample in data/latest_tracking.json on the server; `null` means tracking is lost. */
export function sendLiveSample(sample: Sample | null): void {
  if (trackingSocket.readyState !== WebSocket.OPEN) return;
  trackingSocket.send(JSON.stringify(sample ? { tracking: true, ...sample } : { tracking: false }));
}
