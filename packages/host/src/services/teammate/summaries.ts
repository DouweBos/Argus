import type { Teammate } from "./models";
import type { TeammateThread } from "./threads";
import {
  hasUnreadReport,
  listAutomationRuns,
  markRunReportRead,
} from "../automation/manager";
import { dutiesOf, listTeammates } from "./manager";
import { listThreads } from "./threads";

export interface TeammateSummary {
  teammate: Teammate;
  duty_count: number;
  last_run_at: number | null;
  has_unread_report: boolean;
  /** The conversation touched last, for the list's preview line. */
  latest_thread?: TeammateThread | null;
  /** A duty run is queued or in flight. */
  working?: boolean;
}

/** When it last did anything: a duty ran or someone said something to it. */
function lastActivityAt(summary: TeammateSummary): number {
  const thread = summary.latest_thread;

  return Math.max(
    summary.last_run_at ?? 0,
    thread ? (thread.last_message_at ?? thread.last_opened_at) : 0,
  );
}

/** Most recently active first, like a chat app's conversation list. */
export function teammateSummaries(): TeammateSummary[] {
  return listTeammates()
    .map((teammate) => summarize(teammate))
    .sort((a, b) => lastActivityAt(b) - lastActivityAt(a));
}

function summarize(teammate: Teammate): TeammateSummary {
  const dutyIds = new Set(dutiesOf(teammate.id).map((d) => d.id));
  const runs = listAutomationRuns().filter((r) => dutyIds.has(r.automation_id));

  return {
    teammate,
    duty_count: dutyIds.size,
    last_run_at: runs.reduce<number | null>(
      (newest, r) =>
        newest === null || r.started_at > newest ? r.started_at : newest,
      null,
    ),
    has_unread_report: runs.some(hasUnreadReport),
    latest_thread: listThreads(teammate.id)[0] ?? null,
    working: runs.some((r) => r.status === "running" || r.status === "queued"),
  };
}

/** Duty reports reach you as the teammate's messages, so opening the conversation reads them. */
export function markTeammateReportsRead(teammateId: string): void {
  const dutyIds = new Set(dutiesOf(teammateId).map((d) => d.id));
  for (const run of listAutomationRuns()) {
    if (dutyIds.has(run.automation_id) && hasUnreadReport(run)) {
      markRunReportRead(run.id);
    }
  }
}
