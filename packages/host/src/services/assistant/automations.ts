/**
 * Automations changed on the assistant's behalf, through the same services
 * the app's commands call, each recorded so its card can undo it.
 */

import type {
  Automation,
  AutomationTrigger,
  CreateAutomationInput,
  UpdateAutomationInput,
} from "../automation/models";
import { cronLabel } from "@argus/client-core";
import type {
  AssistantChange,
  AssistantChangeDelta,
} from "@argus/remote-protocol";
import path from "node:path";
import {
  createAutomation,
  deleteAutomation,
  requireAutomation,
  setAutomationEnabled,
  updateAutomation,
} from "../automation/manager";
import { startAutomationRun } from "../automation/runner";
import {
  releaseSnapshot,
  restoreAutomationSnapshot,
  snapshotAutomation,
} from "./trash";
import { recordChange } from "./undo";

/** The trigger in words, for a card and for the assistant's listings. */
export function triggerLabel(trigger: AutomationTrigger): string {
  switch (trigger.kind) {
    case "schedule":
      return `${cronLabel(trigger.cron)} (${trigger.timezone})`;
    case "once":
      return `Once, ${trigger.at.replace("T", " ")} (${trigger.timezone})`;
    case "manual":
      return "Manual";
    case "signal":
      return "On events";
    case "webhook":
      return "On webhook";
    case "slack":
      return `Slack messages in #${trigger.channel.name}`;
  }
}

/** Project paths as the user names them. */
export function projectsLabel(repoRoots: string[]): string {
  return repoRoots.length === 0
    ? "No projects"
    : repoRoots.map((r) => path.basename(r)).join(", ");
}

const TEXT_FIELDS = new Set([
  "description",
  "extra_instructions",
  "playbook",
  "precheck_command",
  "soul",
  "tagline",
]);

/** A field's value as a card row shows it: never a blob or raw JSON. */
export function displayValue(key: string, value: unknown): unknown {
  if (key === "trigger" && value && typeof value === "object") {
    return triggerLabel(value as AutomationTrigger);
  }
  if (key === "scope" && value && typeof value === "object") {
    return projectsLabel((value as { repo_roots: string[] }).repo_roots);
  }
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    return "Custom";
  }

  return value;
}

const DELTA_KEYS: Record<string, string> = {
  trigger: "schedule",
  scope: "projects",
};

/** Prose doesn't fit a row; the card just says it was rewritten. */
function isLongText(key: string, before: unknown, after: unknown): boolean {
  return (
    TEXT_FIELDS.has(key) &&
    [before, after].some((v) => typeof v === "string" && v.length > 40)
  );
}

/** One row per patched field that actually changed. */
export function fieldDeltas(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  keys: string[],
): AssistantChangeDelta[] {
  return keys
    .filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]))
    .map((key) =>
      isLongText(key, before[key], after[key])
        ? { key, after: "Rewritten" }
        : {
            key: DELTA_KEYS[key] ?? key,
            before: displayValue(key, before[key]),
            after: displayValue(key, after[key]),
          },
    );
}

export function automationSummaryDeltas(
  automation: Automation,
): AssistantChangeDelta[] {
  return [
    { key: "schedule", after: triggerLabel(automation.trigger) },
    { key: "projects", after: projectsLabel(automation.scope.repo_roots) },
    { key: "enabled", after: automation.enabled },
  ];
}

export function assistantCreateAutomation(input: CreateAutomationInput): {
  automation: Automation;
  change: AssistantChange;
} {
  const automation = createAutomation(input);
  const change = recordChange(
    {
      kind: "automation",
      action: "create",
      scope: null,
      repo_root: null,
      subject: automation.name,
      deltas: automationSummaryDeltas(automation),
    },
    () => deleteAutomation(automation.id),
  );

  return { automation, change };
}

export function assistantUpdateAutomation(
  id: string,
  patch: UpdateAutomationInput,
): { automation: Automation; change: AssistantChange } {
  const before = structuredClone(requireAutomation(id));
  const keys = Object.keys(patch).filter((k) => k !== "teammate_id");
  if (keys.length === 0) {
    throw "Nothing to change: the patch is empty.";
  }
  const automation = updateAutomation(id, patch);
  const back = Object.fromEntries(
    keys.map((k) => [k, before[k as keyof Automation]]),
  ) as UpdateAutomationInput;
  const change = recordChange(
    {
      kind: "automation",
      action: "update",
      scope: null,
      repo_root: null,
      subject: automation.name,
      deltas: fieldDeltas(
        before as unknown as Record<string, unknown>,
        automation as unknown as Record<string, unknown>,
        keys,
      ),
    },
    () => {
      updateAutomation(id, back);
    },
  );

  return { automation, change };
}

export function assistantSetAutomationEnabled(
  id: string,
  enabled: boolean,
): { automation: Automation; change: AssistantChange } {
  const wasEnabled = requireAutomation(id).enabled;
  const automation = setAutomationEnabled(id, enabled);
  const change = recordChange(
    {
      kind: "automation",
      action: enabled ? "enable" : "disable",
      scope: null,
      repo_root: null,
      subject: automation.name,
      deltas: [{ key: "enabled", before: wasEnabled, after: enabled }],
    },
    () => {
      setAutomationEnabled(id, wasEnabled);
    },
  );

  return { automation, change };
}

/** Fire it now, like Run Now; a run can't be taken back. */
export function assistantRunAutomation(id: string) {
  const automation = requireAutomation(id);
  const run = startAutomationRun(id, "manual");
  const change = recordChange({
    kind: "automation",
    action: "run",
    scope: null,
    repo_root: null,
    subject: automation.name,
    deltas: [{ key: "status", after: run.status }],
  });

  return { run, change };
}

/** Delete it; Undo puts back the same automation, history and memory. */
export function assistantDeleteAutomation(id: string): AssistantChange {
  const snapshot = snapshotAutomation(id);
  try {
    deleteAutomation(id);
  } catch (e) {
    releaseSnapshot(snapshot);
    throw e;
  }

  return recordChange(
    {
      kind: "automation",
      action: "delete",
      scope: null,
      repo_root: null,
      subject: snapshot.automation.name,
      deltas: [],
    },
    () => restoreAutomationSnapshot(snapshot),
    () => releaseSnapshot(snapshot),
  );
}
