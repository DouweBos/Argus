/**
 * The automation detail's page list: what each settings page is set to now,
 * whether it has unsaved changes, and whether it can be saved.
 */

import type { AutomationSection } from "../routes/route";
import type {
  AutomationInput,
  RemoteAutomationDetail,
} from "@argus/remote-protocol";
import { draftScheduleError, draftToInput } from "./draft";
import { AUTONOMY_LABELS, scheduleLabel } from "./format";

export const AUTOMATION_PAGE_TITLES: Record<AutomationSection, string> = {
  instructions: "Instructions",
  schedule: "Schedule",
  scope: "Scope",
  behaviour: "Behaviour",
  memory: "Memory",
};

/** Which saved fields each page edits; the enable switch is the toolbar's. */
const PAGE_FIELDS: Record<AutomationSection, (keyof AutomationInput)[]> = {
  instructions: ["name", "description", "playbook", "extra_instructions"],
  schedule: [
    "trigger_kind",
    "cron",
    "run_at",
    "signal",
    "webhook",
    "timezone",
    "catch_up",
    "slack_channel",
    "slack_match",
    "slack_text",
    "precheck_command",
    "precheck_timeout_seconds",
    "continue_conversation",
  ],
  scope: ["repo_roots", "source_ids"],
  behaviour: [
    "autonomy",
    "runner",
    "model",
    "claude_account_id",
    "guardrails",
    "report_slack_channel",
  ],
  memory: [],
};

/** Whether this page's fields differ from what the computer holds. */
export function automationPageChanged(
  page: AutomationSection,
  draft: RemoteAutomationDetail,
  saved: RemoteAutomationDetail,
): boolean {
  const a = draftToInput(draft);
  const b = draftToInput(saved);

  return PAGE_FIELDS[page].some(
    (key) => JSON.stringify(a[key]) !== JSON.stringify(b[key]),
  );
}

/** Empty name or playbook → Instructions; no valid trigger → Schedule. */
export function automationPageInvalid(
  page: AutomationSection,
  draft: RemoteAutomationDetail,
): boolean {
  if (page === "instructions") {
    return !draft.name.trim() || !draft.playbook.trim();
  }

  return page === "schedule" && draftScheduleError(draft) !== null;
}

/** "Argus, conductor +1". */
export function projectsSummary(names: string[]): string {
  if (names.length === 0) {
    return "No projects";
  }
  const shown = names.slice(0, 2).join(", ");

  return names.length > 2 ? `${shown} +${names.length - 2}` : shown;
}

/** What a page's row says it is set to now. */
export function automationPageSummary(
  page: AutomationSection,
  draft: RemoteAutomationDetail,
  {
    memoryCount = null,
    projectName = (root) => root.split("/").filter(Boolean).pop() ?? root,
  }: {
    memoryCount?: number | null;
    projectName?: (repoRoot: string) => string;
  } = {},
): string {
  switch (page) {
    case "instructions":
      return (
        draft.playbook
          .split("\n")
          .map((line) => line.replace(/^#+\s*/, "").trim())
          .find(Boolean) ?? "Empty"
      );
    case "schedule":
      return scheduleLabel(draft);
    case "scope":
      return projectsSummary(draft.repo_roots.map(projectName));
    case "behaviour":
      return draft.autonomy ? AUTONOMY_LABELS[draft.autonomy] : "Inherit";
    case "memory":
      if (memoryCount === null) {
        return "";
      }

      return `${memoryCount} ${memoryCount === 1 ? "memory" : "memories"}`;
  }
}
