import type { RemoteToolCall } from "@argus/remote-protocol";
import { describe, expect, it } from "vitest";
import {
  parseSettingsChangeResult,
  settingLabel,
  settingsChangeOf,
  settingsScopeTitle,
  settingValue,
} from "./settingsChange";

// Same cases as ArgusCore's SettingsChangeTests.
const RESULT = JSON.stringify({
  change_id: "c1",
  scope: "app",
  repo_root: null,
  deltas: [
    { key: "theme", before: "dark", after: "light" },
    { key: "ui_scale", before: 1, after: 1.25 },
    { key: "notifications_enabled", after: false },
  ],
});

function call(extra: Partial<RemoteToolCall> = {}): RemoteToolCall {
  return {
    id: "t1",
    name: "mcp__argus__update_settings",
    input: {},
    result_blocks: [{ type: "text", text: RESULT }],
    status: "done",
    ...extra,
  };
}

describe("parseSettingsChangeResult", () => {
  it("reads each delta as a row in words", () => {
    expect(parseSettingsChangeResult(RESULT)).toEqual({
      id: "c1",
      scope: "app",
      rows: [
        { key: "theme", label: "Theme", before: "Dark", after: "Light" },
        { key: "ui_scale", label: "Display size", before: "1", after: "1.25" },
        {
          key: "notifications_enabled",
          label: "Notifications enabled",
          before: "Default",
          after: "Off",
        },
      ],
    });
  });

  it("rejects anything that isn't a change", () => {
    expect(parseSettingsChangeResult("Unknown setting: foo")).toBeNull();
    expect(parseSettingsChangeResult("{}")).toBeNull();
    expect(
      parseSettingsChangeResult(
        JSON.stringify({ change_id: "c", scope: "app", deltas: [{}] }),
      ),
    ).toBeNull();
  });
});

describe("settingsChangeOf", () => {
  it("reads a successful update_settings call", () => {
    expect(settingsChangeOf(call())?.id).toBe("c1");
  });

  it("ignores failures and other tools", () => {
    expect(settingsChangeOf(call({ is_error: true }))).toBeNull();
    expect(settingsChangeOf(call({ name: "Read" }))).toBeNull();
    expect(settingsChangeOf(call({ result_blocks: [] }))).toBeNull();
  });
});

describe("values and labels", () => {
  it("never shows raw JSON", () => {
    expect(settingValue(null)).toBe("Default");
    expect(settingValue(undefined)).toBe("Default");
    expect(settingValue(true)).toBe("On");
    expect(settingValue(14)).toBe("14");
    expect(settingValue("")).toBe("Empty");
    expect(settingValue("follow_system")).toBe("Follow system");
    expect(settingValue("Menlo")).toBe("Menlo");
    expect(settingValue("https://example.com")).toBe("https://example.com");
    expect(settingValue(["a"])).toBe("1 item");
    expect(settingValue(["a", "b"])).toBe("2 items");
    expect(settingValue({ a: 1 })).toBe("Custom");
  });

  it("names keys and scopes as Settings does", () => {
    expect(settingLabel("editor_font_size")).toBe("Editor font size");
    expect(settingLabel("color_theme")).toBe("Colour theme");
    expect(settingsScopeTitle("project")).toBe("Project Settings");
    expect(settingsScopeTitle("user_project")).toBe("Your Project Preferences");
    expect(settingsScopeTitle("mac")).toBe("Mac App");
    expect(settingsScopeTitle("app")).toBe("Settings");
  });
});
