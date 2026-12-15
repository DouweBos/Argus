/**
 * The automation Overview's pieces: its status line, each run's outcome in
 * words, the run strip and the track record funnel. Port of ArgusCore's
 * `AutomationOverviewModel`; the tests share its strings.
 */

import type {
  AutomationCalibration,
  RemoteAutomation,
  RemoteAutomationRun,
  RemoteAutomationRunStatus,
} from "@argus/remote-protocol";
import { isRunActive } from "./format";
import { automationRunsWhen } from "./sentence";

type StripRun = Pick<
  RemoteAutomationRun,
  "cost_usd" | "finished_at" | "id" | "started_at" | "status"
>;
type OutcomeRun = Pick<
  RemoteAutomationRun,
  "error" | "report_preview" | "status"
>;

export type AutomationStatusState =
  | { kind: "failed"; runId: string }
  | { kind: "onTrigger" }
  | { kind: "paused" }
  | { kind: "running"; runId: string; since: number }
  | { kind: "scheduled"; next: number };

/** The status line's one trailing action. */
export type AutomationStatusAction =
  | { kind: "open"; runId: string }
  | { kind: "openRun"; runId: string }
  | { kind: "turnOn" };

export interface AutomationStatusLine {
  state: AutomationStatusState;
  text: string;
  action: AutomationStatusAction | null;
  warning: boolean;
}

/** Running beats paused, paused beats a failed last run, and only then the next time. */
export function automationStatusLine(
  automation: Pick<RemoteAutomation, "enabled" | "next_run_at">,
  detail: Parameters<typeof automationRunsWhen>[0] | null,
  runs: (OutcomeRun & StripRun)[],
  now: Date = new Date(),
): AutomationStatusLine {
  const newestFirst = [...runs].sort((a, b) => b.started_at - a.started_at);
  const running = newestFirst.find(isRunActive);
  if (running) {
    return {
      state: { kind: "running", runId: running.id, since: running.started_at },
      text: `Running now · ${elapsedLabel(running.started_at, now)}`,
      action: { kind: "open", runId: running.id },
      warning: false,
    };
  }
  if (!automation.enabled) {
    return {
      state: { kind: "paused" },
      text: "Paused",
      action: { kind: "turnOn" },
      warning: false,
    };
  }
  const last = newestFirst.find((r) => r.status !== "skipped");
  if (last?.status === "failed") {
    const reason =
      (last.error ? firstLine(last.error) : null) ?? "no reason given";

    return {
      state: { kind: "failed", runId: last.id },
      text: `Last run failed: ${reason}`,
      action: { kind: "openRun", runId: last.id },
      warning: true,
    };
  }
  if (automation.next_run_at !== null) {
    return {
      state: { kind: "scheduled", next: automation.next_run_at },
      text: `Next run ${whenLabel(automation.next_run_at, now)}`,
      action: null,
      warning: false,
    };
  }

  return {
    state: { kind: "onTrigger" },
    text: detail ? automationRunsWhen(detail) : "Runs on its trigger",
    action: null,
    warning: false,
  };
}

/** "3m", "1h 4m": how long a run has been going. */
export function elapsedLabel(
  startedAt: number,
  now: Date = new Date(),
): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - startedAt) / 60_000));
  if (minutes < 1) {
    return "just started";
  }
  if (minutes < 60) {
    return `${minutes}m`;
  }

  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function sameDay(a: Date, b: Date): boolean {
  return a.toDateString() === b.toDateString();
}

/** "today at 9:00", "tomorrow at 9:00", "Thu at 9:00", "Jan 5 at 9:00". */
export function whenLabel(epochMs: number, now: Date = new Date()): string {
  const date = new Date(epochMs);
  const time = date.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  if (sameDay(date, now)) {
    return `today at ${time}`;
  }
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  if (sameDay(date, tomorrow)) {
    return `tomorrow at ${time}`;
  }
  const week = new Date(now);
  week.setDate(now.getDate() + 6);
  if (date < week) {
    return `${date.toLocaleDateString(undefined, { weekday: "short" })} at ${time}`;
  }

  return `${date.toLocaleDateString(undefined, { month: "short", day: "numeric" })} at ${time}`;
}

/** The first non-blank line, trimmed; null when there is none. */
function firstLine(text: string): string | null {
  return (
    text
      .split(/\r?\n|\r/)
      .map((line) => line.trim())
      .find((line) => line.length > 0) ?? null
  );
}

/** The precheck's reasons start "Skipped — …"; the row says Skipped already. */
function withoutSkippedPrefix(line: string): string {
  for (const prefix of ["Skipped — ", "Skipped - ", "Skipped: "]) {
    if (line.startsWith(prefix)) {
      const rest = line.slice(prefix.length);

      return rest.charAt(0).toLowerCase() + rest.slice(1);
    }
  }

  return line;
}

/** What a run came to: "3 proposals", "Skipped: no new issues", "Failed: …". */
export function runOutcomeText(run: OutcomeRun): string {
  const reason = run.error ? firstLine(run.error) : null;
  switch (run.status) {
    case "queued":
      return "Waiting to start";
    case "running":
      return "Running";
    case "cancelled":
      return "Cancelled";
    case "skipped":
      return `Skipped: ${reason ? withoutSkippedPrefix(reason) : "nothing to do"}`;
    case "failed":
      return `Failed: ${reason ?? "no reason given"}`;
    case "succeeded":
      return (
        (run.report_preview ? firstLine(run.report_preview) : null) ??
        "Finished without a report"
      );
  }
}

export interface RunStripBar {
  id: string;
  status: RemoteAutomationRunStatus;
  /** 0…1 of the longest run in the strip; a running run counts up to now. */
  height: number;
}

export interface RunStrip {
  /** Oldest first. */
  bars: RunStripBar[];
  /** "26 succeeded · 2 failed · 2 skipped · $12.40". */
  summary: string;
}

export const RUN_STRIP_LIMIT = 30;

const STRIP_COUNTS: [RemoteAutomationRunStatus, string][] = [
  ["succeeded", "succeeded"],
  ["failed", "failed"],
  ["skipped", "skipped"],
  ["cancelled", "cancelled"],
  ["running", "running"],
];

/** The last thirty runs, oldest first, and the line under them. */
export function runStrip(runs: StripRun[], now: Date = new Date()): RunStrip {
  const shown = [...runs]
    .sort((a, b) => b.started_at - a.started_at)
    .slice(0, RUN_STRIP_LIMIT)
    .reverse();
  const nowMs = now.getTime();
  const durations = shown.map((r) =>
    Math.max(0, (r.finished_at ?? nowMs) - r.started_at),
  );
  const longest = Math.max(0, ...durations);
  const bars = shown.map((run, i) => ({
    id: run.id,
    status: run.status,
    height: longest > 0 ? Math.max(0.15, durations[i] / longest) : 0.15,
  }));
  const counts: string[] = [];
  for (const [status, word] of STRIP_COUNTS) {
    const count = shown.filter(
      (r) =>
        r.status === status || (status === "running" && r.status === "queued"),
    ).length;
    if (count > 0) {
      counts.push(`${count} ${word}`);
    }
  }
  const cost = shown.reduce((sum, r) => sum + (r.cost_usd ?? 0), 0);
  if (cost > 0) {
    counts.push(`$${cost.toFixed(2)}`);
  }

  return { bars, summary: counts.join(" · ") };
}

export interface TrackRecordDismissal {
  title: string;
  reason: string;
}

export interface TrackRecordFunnel {
  proposed: number;
  kept: number;
  merged: number;
  /** Newest first, at most three; Show All lists the rest. */
  dismissals: TrackRecordDismissal[];
  moreDismissals: number;
}

/** Proposed → Kept → Merged; null until it has proposed something. */
export function trackRecordFunnel(
  calibration: AutomationCalibration | null | undefined,
): TrackRecordFunnel | null {
  if (!calibration || calibration.sample <= 0) {
    return null;
  }

  return {
    proposed: calibration.sample,
    kept:
      calibration.accepted + calibration.auto_started + calibration.resolved,
    merged: calibration.merged,
    dismissals: calibration.dismissals
      .slice(0, 3)
      .map(({ title, reason }) => ({ title, reason })),
    moreDismissals: Math.max(0, calibration.dismissals.length - 3),
  };
}
