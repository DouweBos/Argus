/**
 * What an assistant `update_settings` call changed, read from its tool
 * result, in the words its card shows: "Theme: Dark → Light". The TS twin of
 * ArgusCore's `SettingsChange`.
 */

import type { RemoteToolCall } from "@argus/remote-protocol";

export const SETTINGS_CHANGE_TOOL = "mcp__argus__update_settings";

export interface SettingsChangeRow {
  key: string;
  label: string;
  before: string;
  after: string;
}

export interface SettingsChange {
  /** The change id `assistant.undo` takes. */
  id: string;
  scope: string;
  rows: SettingsChangeRow[];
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

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** The tool's result text, or null when it isn't a change. */
export function parseSettingsChangeResult(text: string): SettingsChange | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (
    !isRecord(raw) ||
    typeof raw.change_id !== "string" ||
    typeof raw.scope !== "string" ||
    !Array.isArray(raw.deltas)
  ) {
    return null;
  }
  const rows: SettingsChangeRow[] = [];
  for (const delta of raw.deltas) {
    if (!isRecord(delta) || typeof delta.key !== "string") {
      return null;
    }
    rows.push({
      key: delta.key,
      label: settingLabel(delta.key),
      before: settingValue(delta.before),
      after: settingValue(delta.after),
    });
  }

  return { id: raw.change_id, scope: raw.scope, rows };
}

/** Null for anything but a finished, successful `update_settings`. */
export function settingsChangeOf(call: RemoteToolCall): SettingsChange | null {
  if (call.name !== SETTINGS_CHANGE_TOOL || call.is_error === true) {
    return null;
  }
  const text = call.result_blocks
    .map((b) => (b.type === "text" ? b.text : ""))
    .join("");

  return parseSettingsChangeResult(text);
}
