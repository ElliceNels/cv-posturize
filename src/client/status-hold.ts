/** Pick which posture status label shows, so it doesn't flicker. */

import { STATUS_HOLD_MS } from "./config";
import type { PostureStatus } from "./posture";

/**
 * Posture changes show at once (`classifyPosture` keeps them from flickering), but tracking lost/found only once it's
 * lasted `STATUS_HOLD_MS`, so a frame or two without tracking doesn't flash label.
 */
export class StatusHold {
    #shown: PostureStatus | null = null;
    #pending: { status: PostureStatus | null; since: number } | null = null;

    /** Status showing now. */
    get shown(): PostureStatus | null {
        return this.#shown;
    }

    /** @returns The status to show. */
    update(status: PostureStatus | null): PostureStatus | null {
        if (status === this.#shown || (status !== "lost" && this.#shown !== "lost")) this.#show(status);
        else if (this.#pending?.status !== status) this.#pending = { status, since: Date.now() };
        else if (Date.now() - this.#pending.since >= STATUS_HOLD_MS) this.#show(status);
        return this.#shown;
    }

    reset(): void {
        this.#show(null);
    }

    #show(status: PostureStatus | null): void {
        this.#shown = status;
        this.#pending = null;
    }
}
