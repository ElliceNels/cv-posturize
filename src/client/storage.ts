import type { Baseline, Sample, Threshold } from "./posture";

const BASELINE_KEY = "posturize.postureBaseline.v1";
const THRESHOLD_KEY = "posturize.alertThreshold.v1";
type CalibrationKind = "baseline" | "threshold";

/** @returns `null` if the key doesn't exist or holds invalid JSON. */
function loadJson<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

export const loadBaseline = () => loadJson<Baseline>(BASELINE_KEY);
export const loadThreshold = () => loadJson<Threshold>(THRESHOLD_KEY);

export function saveBaseline(baseline: Baseline): void {
  localStorage.setItem(BASELINE_KEY, JSON.stringify(baseline));
  // A threshold is measured from the old baseline, so it's meaningless against the new one.
  localStorage.removeItem(THRESHOLD_KEY);
  saveServerCopy("baseline", baseline);
}

export function saveThreshold(threshold: Threshold): void {
  localStorage.setItem(THRESHOLD_KEY, JSON.stringify(threshold));
  saveServerCopy("threshold", threshold);
}

/** Keep a copy in data/posture_<kind>.json on the server. */
function saveServerCopy(kind: CalibrationKind, value: Baseline | Threshold): void {
  fetch(`/api/${kind}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value),
  }).catch(() => {
    window.alert(`The ${kind} is saved in the browser, but the server couldn't write its copy.`);
  });
}

const trackingSocket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/tracking`);

/** Call `onLost` when the server stops. */
export const onServerLost = (onLost: () => void) => trackingSocket.addEventListener("close", onLost);

/** Keep the latest sample in data/latest_tracking.json on the server; `null` means tracking is lost. */
export function sendLiveSample(sample: Sample | null): void {
  if (trackingSocket.readyState !== WebSocket.OPEN) return;
  trackingSocket.send(JSON.stringify(sample ? { tracking: true, ...sample } : { tracking: false }));
}
