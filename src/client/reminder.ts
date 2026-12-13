/** Beep when posture stays poor. */

import * as audio from "./audio";
import { REMINDER_AFTER_MS } from "./config";
import type { PostureStatus } from "./posture";

/** Beep once posture's been poor for `REMINDER_AFTER_MS`, then again every `REMINDER_AFTER_MS` it stays that way. */
export class PostureReminder {
    /** When posture turned poor or reminder last beeped; `null` while posture is fine. */
    #poorSince: number | null = null;

    update(status: PostureStatus | null): void {
        if (status !== "forward" && status !== "leaning") this.#poorSince = null;
        else if (this.#poorSince === null) this.#poorSince = Date.now();
        else if (Date.now() - this.#poorSince >= REMINDER_AFTER_MS) {
            audio.playPostureReminder();
            this.#poorSince = Date.now();
        }
    }

    reset(): void {
        this.#poorSince = null;
    }
}
