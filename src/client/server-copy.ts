/** Send calibrations & live tracking to server, which saves them in data/. */

import type { Baseline, CalibrationKind, Sample, Threshold } from "./posture";
import { openSocket } from "./socket";

// App never reads these copies back: reload starts fresh (baseline only fits camera position it was
// recorded at).

export const saveBaseline = (baseline: Baseline) => saveServerCopy("baseline", baseline);
export const saveThreshold = (threshold: Threshold) => saveServerCopy("threshold", threshold);

/** Keep copy in data/posture_<kind>.json on server. */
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

const trackingSocket = openSocket("/ws/tracking");

/** Keep latest sample in data/latest_tracking.json on server; `null` = tracking lost. */
export function sendLiveSample(sample: Sample | null): void {
    if (trackingSocket.readyState !== WebSocket.OPEN) return;

    trackingSocket.send(JSON.stringify(sample ? { tracking: true, ...sample } : { tracking: false }));
}
