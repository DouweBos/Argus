/** What the teammates list says: card lines, the Now strip and the background automations. */

import type {
  RemoteAutomation,
  RemoteAutomationRun,
  TeammateSummary,
} from "@argus/remote-protocol";
import {
  clockTimeLabel,
  formatRelative,
  runStatusTone,
  untilLabel,
} from "@argus/client-core";
import { threadLastActiveAt, threadLastMessage } from "./teammateRowText";

type Duty = Pick<RemoteAutomation, "enabled" | "next_run_at" | "teammate_id">;

/** The soonest next run among a teammate's enabled duties. */
export function teammateNextRunAt(
  teammateId: string,
  automations: Duty[],
): number | null {
  const times = automations
    .filter((a) => a.teammate_id === teammateId && a.enabled)
    .map((a) => a.next_run_at)
    .filter((t): t is number => typeof t === "number");

  return times.length ? Math.min(...times) : null;
}

function dutiesLabel(count: number): string {
  return count === 1 ? "1 duty" : `${count} duties`;
}

/** The card's footer: how many duties, and when the next one runs. */
export function teammateFooter(
  summary: Pick<TeammateSummary, "duty_count" | "teammate">,
  automations: Duty[],
  now: Date = new Date(),
): string {
  const count = summary.duty_count;
  if (count === 0) {
    return "No duties";
  }
  if (!summary.teammate.enabled) {
    return `${dutiesLabel(count)} · paused`;
  }
  const next = teammateNextRunAt(summary.teammate.id, automations);

  return next === null
    ? `${dutiesLabel(count)} · on a trigger`
    : `${dutiesLabel(count)} · next ${clockTimeLabel(next, now)}`;
}

export type TeammateMessageTone = "muted" | "plain" | "warning" | "working";

export interface TeammateMessage {
  text: string;
  tone: TeammateMessageTone;
  /** Where the conversation came from; null for the app. */
  surface: "handoff" | "linear" | "slack" | null;
}

/** The card's last-message line; null when the tagline already says enough. */
export function teammateMessage(summary: TeammateSummary): TeammateMessage | null {
  if (summary.working) {
    const duty = summary.working_duty?.trim() || "a duty";

    return { text: `Working on ${duty}`, tone: "working", surface: null };
  }
  const thread = summary.latest_thread;
  const surface =
    thread && !thread.main && thread.surface !== "direct" ? thread.surface : null;
  if (thread?.failure) {
    return {
      text: `Couldn't finish: ${thread.failure.reason}`,
      tone: "warning",
      surface,
    };
  }
  const last = thread ? threadLastMessage(thread) : "";
  if (last) {
    return { text: last, tone: "plain", surface };
  }
  if (summary.teammate.tagline.trim()) {
    return null;
  }

  return { text: "No conversations yet", tone: "muted", surface: null };
}

/** When the card's last message was said, for its trailing time. */
export function teammateMessageAt(summary: TeammateSummary): number | null {
  const thread = summary.latest_thread;

  return thread ? threadLastActiveAt(thread) : summary.last_run_at;
}

export type NowPart =
  | { kind: "working"; label: string; teammateId: string }
  | { kind: "reports"; label: string }
  | { kind: "upcoming"; label: string };

/** The Now strip's parts, in order; empty when nothing is working, unread or scheduled. */
export function nowParts(
  summaries: TeammateSummary[],
  automations: Duty[],
  now: Date = new Date(),
): NowPart[] {
  const parts: NowPart[] = [];
  const working = summaries.filter((s) => s.working);
  if (working.length > 0) {
    parts.push({
      kind: "working",
      label: `${working.length} working now`,
      teammateId: working[0].teammate.id,
    });
  }
  const unread = summaries.filter((s) => s.has_unread_report).length;
  if (unread > 0) {
    parts.push({
      kind: "reports",
      label: `${unread} new report${unread === 1 ? "" : "s"}`,
    });
  }
  // A paused teammate's duties don't fire.
  const active = new Set(
    summaries.filter((s) => s.teammate.enabled).map((s) => s.teammate.id),
  );
  const next = automations
    .filter((a) => a.enabled && a.teammate_id && active.has(a.teammate_id))
    .map((a) => a.next_run_at)
    .filter((t): t is number => typeof t === "number")
    .sort((a, b) => a - b)[0];
  if (next !== undefined) {
    parts.push({
      kind: "upcoming",
      label: `next duty ${clockTimeLabel(next, now)}`,
    });
  }

  return parts;
}

export const BACKGROUND_ROW_LIMIT = 5;

/** Soonest next run first; ones with no next run after, most recently run first. */
export function backgroundRows<
  T extends Pick<RemoteAutomation, "enabled" | "last_run_at" | "next_run_at">,
>(automations: T[], limit = BACKGROUND_ROW_LIMIT): T[] {
  const next = (a: T) => (a.enabled ? a.next_run_at : null);

  return [...automations]
    .sort((a, b) => {
      const na = next(a);
      const nb = next(b);
      if (na !== null && nb !== null) {
        return na - nb;
      }
      if (na !== null || nb !== null) {
        return na !== null ? -1 : 1;
      }

      return (b.last_run_at ?? 0) - (a.last_run_at ?? 0);
    })
    .slice(0, limit);
}

/** The compact row's trailing time: running, "Next in 14h", else "Ran 2h ago"; null when it never ran. */
export function backgroundRowTime(
  automation: Pick<
    RemoteAutomation,
    "enabled" | "last_run_at" | "next_run_at" | "running"
  >,
  now: Date = new Date(),
): string | null {
  if (automation.running) {
    return "Running";
  }
  if (automation.enabled && automation.next_run_at !== null) {
    return `Next ${untilLabel(automation.next_run_at, now)}`;
  }

  return automation.last_run_at === null
    ? null
    : `Ran ${formatRelative(automation.last_run_at, now.getTime())}`;
}

export type RunDotTone = "accent" | "error" | "idle" | "success" | "warning";

/** The compact row's dot: how its last run went, idle when it never ran. */
export function lastRunTone(
  automationId: string,
  runs: Pick<RemoteAutomationRun, "automation_id" | "status">[],
): RunDotTone {
  const latest = runs.find((r) => r.automation_id === automationId);
  if (!latest) {
    return "idle";
  }
  const tone = runStatusTone(latest.status);

  return tone === "neutral" ? "idle" : tone;
}
