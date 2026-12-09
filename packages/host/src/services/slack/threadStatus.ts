/**
 * A turn's progress as Slack's thread status ("Argus is reading files"), the
 * line with a spinner under the thread. A workspace that refuses it falls back
 * to status reactions until an hour has passed.
 */

import type { SlackBotDeps } from "./deps";
import type { SlackThread } from "./threads";
import { warn } from "@argus/host/logger";
import { SlackApiError } from "./api";

const RETRY_MS = 60 * 60_000;
/** Slack drops a thread status after two minutes without a reply. */
const REFRESH_MS = 60_000;
/** One activity that outlasts half an hour loses its status. */
const REFRESHES = 30;
/** Errors that say nothing about whether the method works here. */
const TRANSIENT = new Set(["ratelimited", "internal_error", "fatal_error"]);

export class ThreadStatus {
  private refusedSince: number | null = null;
  private reported = false;

  constructor(private readonly deps: SlackBotDeps) {}

  private now(): number {
    return this.deps.now?.() ?? Date.now();
  }

  get available(): boolean {
    return (
      this.refusedSince === null || this.now() - this.refusedSince >= RETRY_MS
    );
  }

  /** Show `status` under the thread, or clear it with "". False when Slack refuses the method. */
  async set(thread: SlackThread, status: string): Promise<boolean> {
    if (!this.available) {
      return false;
    }
    try {
      await this.deps.api.setThreadStatus(
        thread.channel,
        thread.threadTs,
        status,
      );
    } catch (e) {
      if (
        e instanceof SlackApiError &&
        !TRANSIENT.has(e.code) &&
        !e.code.startsWith("http_5")
      ) {
        this.markRefused(e.code);

        return false;
      }
      warn(`[slack] couldn't set the thread status: ${String(e)}`);

      return true;
    }
    this.refusedSince = null;

    return true;
  }

  /** Re-send `status` before Slack times it out, until the returned stop is called. */
  keepAlive(thread: SlackThread, status: string): () => void {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    const tick = (left: number): void => {
      timer = setTimeout(() => {
        this.set(thread, status)
          .then(() => {
            if (left > 1 && !stopped) {
              tick(left - 1);
            }
          })
          .catch(() => undefined);
      }, REFRESH_MS);
    };
    tick(REFRESHES);

    return () => {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
      }
    };
  }

  private markRefused(code: string): void {
    this.refusedSince = this.now();
    if (!this.reported) {
      this.reported = true;
      warn(
        `[slack] thread status refused (${code}); showing status reactions instead`,
      );
      this.deps.telemetry.statusFallback("thread_status_refused");
    }
  }
}
