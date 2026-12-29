/**
 * What an assistant change tool (settings, automations, teammates, blueprints) did, read
 * from its tool result, in the words its card shows: "Theme: Dark → Light".
 * The TS twin of ArgusCore's change card parser.
 */

import type {
  AssistantChangeAction,
  AssistantChangeCatchUp,
  AssistantChangeKind,
  RemoteToolCall,
} from "@argus/remote-protocol";

const ARGUS_TOOL_PREFIX = "mcp__argus__";

export interface AssistantChangeRow {
  key: string;
  label: string;
  /** Null when there was nothing before, e.g. a new automation's schedule. */
  before: string | null;
  after: string;
}

export interface AssistantChangeSummary {
  /** The change id `assistant.undo` takes. */
  id: string;
  kind: AssistantChangeKind;
  action: AssistantChangeAction;
  /** Settings only. */
  scope: string | null;
  /** The automation's or teammate's name. */
  subject: string | null;
  /** A teammate's change to itself, as one line: "Now following #checkout until 29 Dec". */
  line: string | null;
  undoable: boolean;
  rows: AssistantChangeRow[];
  /** A follow's Catch up: offered while `run_id` is null, then a link to the run. */
  catchUp: AssistantChangeCatchUp | null;
}

/** What a change line offers for Catch up: the button, a link to its run, or nothing. */
export type AssistantCatchUpOffer =
  | { state: "offer" }
  | { state: "started"; automationId: string; runId: string }
  | null;

/** Nothing once the change is undone; the live change's `catch_up` wins over the chat's copy. */
export function assistantCatchUpOffer(
  catchUp: AssistantChangeCatchUp | null | undefined,
  undone: boolean,
): AssistantCatchUpOffer {
  if (!catchUp || undone) {
    return null;
  }

  return catchUp.run_id === null
    ? { state: "offer" }
    : {
        state: "started",
        automationId: catchUp.automation_id,
        runId: catchUp.run_id,
      };
}

function catchUpOf(raw: unknown): AssistantChangeCatchUp | null {
  if (
    !isRecord(raw) ||
    typeof raw.automation_id !== "string" ||
    !Array.isArray(raw.follow_ids)
  ) {
    return null;
  }

  return {
    automation_id: raw.automation_id,
    follow_ids: raw.follow_ids.filter(
      (id): id is string => typeof id === "string",
    ),
    run_id: typeof raw.run_id === "string" ? raw.run_id : null,
  };
}

const LABELS: Record<string, string> = {
  ui_scale: "Display size",
  llm: "Model",
  default_llm: "Default model",
  color_theme: "Colour theme",
  browser_url: "Browser URL",
  mcp_servers: "MCP servers",
};

/** `editor_font_size` → "Editor font size". */
export function settingLabel(key: string): string {
  const known = LABELS[key];
  if (known) {
    return known;
  }
  const words = key.replace(/_/g, " ");

  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A value as a person reads it; never raw JSON. */
export function settingValue(value: unknown): string {
  if (value === undefined || value === null) {
    return "Default";
  }
  if (typeof value === "boolean") {
    return value ? "On" : "Off";
  }
  if (typeof value === "number") {
    return String(value);
  }
  if (typeof value === "string") {
    if (value === "") {
      return "Empty";
    }

    return /^[a-z][a-z_]*$/.test(value) ? settingLabel(value) : value;
  }
  if (Array.isArray(value)) {
    return value.length === 1 ? "1 item" : `${value.length} items`;
  }

  return "Custom";
}

/** Where it lives, as Settings names it. */
export function settingsScopeTitle(scope: string): string {
  switch (scope) {
    case "project":
      return "Project Settings";
    case "user_project":
      return "Your Project Preferences";
    case "mac":
      return "Mac App";
    default:
      return "Settings";
  }
}

const AUTOMATION_TITLES: Partial<Record<AssistantChangeAction, string>> = {
  create: "Created automation",
  update: "Edited automation",
  delete: "Deleted automation",
  enable: "Turned on automation",
  disable: "Paused automation",
  run: "Started a run",
  move: "Moved to a teammate",
};

const TEAMMATE_TITLES: Partial<Record<AssistantChangeAction, string>> = {
  create: "Created teammate",
  update: "Edited teammate",
  delete: "Deleted teammate",
  enable: "Turned on teammate",
  disable: "Paused teammate",
  add_job: "Added a job",
  remove_job: "Removed a job",
  follow: "Followed",
  unfollow: "Stopped following",
};

const BLUEPRINT_TITLES: Partial<Record<AssistantChangeAction, string>> = {
  create: "Created blueprint",
  update: "Edited blueprint",
  delete: "Deleted blueprint",
  run: "Started a project",
};

const WIDGET_TITLES: Partial<Record<AssistantChangeAction, string>> = {
  create: "Created widget",
  update: "Edited widget",
  delete: "Deleted widget",
  approve: "Approved command",
};

/** The card's title: the settings scope, or what was done to the automation, teammate or blueprint. */
export function assistantChangeTitle(
  change: Pick<AssistantChangeSummary, "action" | "kind" | "scope">,
): string {
  switch (change.kind) {
    case "automation":
      return AUTOMATION_TITLES[change.action] ?? "Edited automation";
    case "teammate":
      return TEAMMATE_TITLES[change.action] ?? "Edited teammate";
    case "blueprint":
      return BLUEPRINT_TITLES[change.action] ?? "Edited blueprint";
    case "widget":
      return WIDGET_TITLES[change.action] ?? "Edited widget";
    default:
      return settingsScopeTitle(change.scope ?? "app");
  }
}

const KINDS: readonly AssistantChangeKind[] = [
  "automation",
  "blueprint",
  "setting",
  "teammate",
  "widget",
];
const ACTIONS: readonly AssistantChangeAction[] = [
  "add_job",
  "approve",
  "create",
  "delete",
  "disable",
  "enable",
  "follow",
  "move",
  "remove_job",
  "run",
  "unfollow",
  "update",
];

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const oneOf = <T extends string>(
  options: readonly T[],
  value: unknown,
  fallback: T,
): T =>
  typeof value === "string" && (options as readonly string[]).includes(value)
    ? (value as T)
    : fallback;

/** The tool's result text, or null when it isn't a change (e.g. a confirmation prompt). */
export function parseAssistantChangeResult(
  text: string,
): AssistantChangeSummary | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (
    !isRecord(raw) ||
    typeof raw.change_id !== "string" ||
    !Array.isArray(raw.deltas)
  ) {
    return null;
  }
  // Older hosts only sent settings changes, without kind/action/undoable/subject.
  const kind = oneOf(KINDS, raw.kind, "setting");
  const action = oneOf(ACTIONS, raw.action, "update");
  const rows: AssistantChangeRow[] = [];
  for (const delta of raw.deltas) {
    if (!isRecord(delta) || typeof delta.key !== "string") {
      return null;
    }
    const beforeless = kind !== "setting" && !("before" in delta);
    rows.push({
      key: delta.key,
      label: settingLabel(delta.key),
      before: beforeless ? null : settingValue(delta.before),
      after: settingValue(delta.after),
    });
  }

  return {
    id: raw.change_id,
    kind,
    action,
    scope: typeof raw.scope === "string" ? raw.scope : null,
    subject:
      typeof raw.subject === "string" && raw.subject !== ""
        ? raw.subject
        : null,
    line: typeof raw.line === "string" && raw.line !== "" ? raw.line : null,
    undoable: typeof raw.undoable === "boolean" ? raw.undoable : true,
    rows,
    catchUp: catchUpOf(raw.catch_up),
  };
}

/** Null for anything but a finished, successful Argus change tool call. */
export function assistantChangeOf(
  call: RemoteToolCall,
): AssistantChangeSummary | null {
  if (
    !call.name.startsWith(ARGUS_TOOL_PREFIX) ||
    call.is_error === true ||
    call.status !== "done"
  ) {
    return null;
  }
  const text = call.result_blocks
    .map((b) => (b.type === "text" ? b.text : ""))
    .join("");

  return parseAssistantChangeResult(text);
}
