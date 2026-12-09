/**
 * A turn's status as one reaction on the message that asked, swapped as the
 * work moves. An app installed before `reactions:write` can't react; then the
 * bridge falls back to a status message and Settings says to update the app.
 */

import type { SlackBotDeps } from "./deps";
import type { SlackThread } from "./threads";
import { warn } from "@argus/host/logger";
import { SlackApiError } from "./api";
import { ACTIVITY_REACTION, FINAL_ACTIVITIES } from "./progress";

export const REACTIONS_WARNING =
  "Update the Slack app from its manifest to get status reactions; until then each request gets a status message.";

/** An app updated since gets another try. */
const RETRY_MS = 60 * 60_000;

const FINAL_REACTIONS = new Set(
  FINAL_ACTIVITIES.map((a) => ACTIVITY_REACTION[a]),
);

export class StatusReactions {
  private missingSince: number | null = null;
  private reported = false;

  constructor(private readonly deps: SlackBotDeps) {}

  private now(): number {
    return this.deps.now?.() ?? Date.now();
  }

  /** False while the app lacks the scope: show a status message instead. */
  get available(): boolean {
    return (
      this.missingSince === null || this.now() - this.missingSince >= RETRY_MS
    );
  }

  /**
   * Put `name` on `ts` as the thread's one status reaction. The previous one
   * goes, unless it was how an earlier ask ended. False when the app can't react.
   */
  async show(thread: SlackThread, ts: string, name: string): Promise<boolean> {
    if (!this.available) {
      return false;
    }
    const current =
      this.deps.threads.get(thread.channel, thread.threadTs)?.reaction ?? null;
    if (current?.ts === ts && current.name === name) {
      return true;
    }
    try {
      await this.deps.api.addReaction(thread.channel, ts, name);
    } catch (e) {
      if (e instanceof SlackApiError && e.code === "missing_scope") {
        this.markMissing();

        return false;
      }
      warn(`[slack] couldn't add the status reaction: ${String(e)}`);

      return true;
    }
    if (this.missingSince !== null) {
      this.missingSince = null;
      this.deps.setWarning?.(null);
    }
    this.deps.threads.put(thread.channel, thread.threadTs, {
      reaction: { ts, name },
    });
    if (current && (current.ts === ts || !FINAL_REACTIONS.has(current.name))) {
      await this.deps.api
        .removeReaction(thread.channel, current.ts, current.name)
        .catch((e: unknown) =>
          warn(`[slack] couldn't remove the status reaction: ${String(e)}`),
        );
    }

    return true;
  }

  private markMissing(): void {
    this.missingSince = this.now();
    this.deps.setWarning?.(REACTIONS_WARNING);
    if (!this.reported) {
      this.reported = true;
      warn(
        "[slack] the app lacks reactions:write; showing status messages until it is updated",
      );
      this.deps.telemetry.statusFallback("missing_scope");
    }
  }
}
