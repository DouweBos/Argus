/**
 * A chat that stops saving must be noticed: each failure streak goes to the
 * error sink and telemetry on its 1st, 10th, 100th… failure, and the save is
 * retried until it goes through.
 */

import type { EventMap } from "../../../telemetryEvents";
import { createLogger } from "@argus/host/logger";
import { capture } from "../../telemetry/telemetry";

const log = createLogger("chat-history");

/** A failed save is tried again this long after, with or without new messages. */
export const SAVE_RETRY_MS = 30_000;

type Props = EventMap["chat_history_save_failed"];

const streaks = new Map<string, number>();

function reasonOf(e: unknown): Props["reason"] {
  const code = (e as NodeJS.ErrnoException | undefined)?.code;
  if (e instanceof RangeError) {
    return "string_length";
  }
  if (code === "ENOSPC" || code === "EDQUOT") {
    return "no_space";
  }

  return code === "EACCES" || code === "EPERM" || code === "EROFS"
    ? "permission"
    : "other";
}

function messageBucket(n: number): Props["message_count_bucket"] {
  if (n <= 100) {
    return "1-100";
  }
  if (n <= 500) {
    return "101-500";
  }

  return n <= 2000 ? "501-2000" : "2000+";
}

/** Record a failed save of `agentId`'s chat. */
export function noteSaveFailed(
  agentId: string,
  messageCount: number,
  e: unknown,
): void {
  const n = (streaks.get(agentId) ?? 0) + 1;
  streaks.set(agentId, n);
  const milestone = n === 1 || n === 10 || n === 100 || n === 1000;
  const text = `saving a chat failed (${n} in a row, ${messageCount} messages): ${String(e)}`;
  if (!milestone) {
    log.warn(text);

    return;
  }
  log.error(text);
  capture("chat_history_save_failed", {
    reason: reasonOf(e),
    consecutive_bucket: n >= 1000 ? "1000+" : (String(n) as "1" | "10" | "100"),
    message_count_bucket: messageBucket(messageCount),
  });
}

export function noteSaveSucceeded(agentId: string): void {
  const n = streaks.get(agentId);
  if (n !== undefined) {
    streaks.delete(agentId);
    log.info(`a chat saved again after ${n} failed saves`);
  }
}

export function forgetSaveStreak(agentId: string): void {
  streaks.delete(agentId);
}
