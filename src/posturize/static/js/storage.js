const BASELINE_KEY = "posturize.postureBaseline.v1";
const THRESHOLD_KEY = "posturize.alertThreshold.v1";

/**
 * Load given key from localStorage.
 * Return null if the key doesn't exist or is invalid JSON.
 *
 * @param {string} key
 * @returns {any}
 */
function load(key) {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

/** @returns {Baseline | null} */
export const loadBaseline = () => load(BASELINE_KEY);

/** @returns {Threshold | null} */
export const loadThreshold = () => load(THRESHOLD_KEY);

/** @param {Baseline} baseline */
export function saveBaseline(baseline) {
  localStorage.setItem(BASELINE_KEY, JSON.stringify(baseline));
  // A threshold is measured from the old baseline, so it's meaningless against the new one.
  localStorage.removeItem(THRESHOLD_KEY);
  upload("baseline", baseline);
}

/** @param {Threshold} threshold */
export function saveThreshold(threshold) {
  localStorage.setItem(THRESHOLD_KEY, JSON.stringify(threshold));
  upload("threshold", threshold);
}

/**
 * Keep a copy in data/posture_<kind>.json on the server.
 *
 * @param {"baseline" | "threshold"} kind
 * @param {Baseline | Threshold} value
 */
function upload(kind, value) {
  fetch(`/api/${kind}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value),
  }).catch(() => {
    window.alert(`The ${kind} is saved in the browser, but the server couldn't write its copy.`);
  });
}
