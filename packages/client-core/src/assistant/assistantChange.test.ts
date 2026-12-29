import type { RemoteToolCall } from "@argus/remote-protocol";
import { describe, expect, it } from "vitest";
import {
  assistantCatchUpOffer,
  assistantChangeOf,
  assistantChangeTitle,
  parseAssistantChangeResult,
  settingLabel,
  settingsScopeTitle,
  settingValue,
} from "./assistantChange";

// Same cases as ArgusCore's change card tests. An older host's settings result: no kind/action/undoable/subject.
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

function call(
  extra: Partial<RemoteToolCall> = {},
  text = RESULT,
): RemoteToolCall {
  return {
    id: "t1",
    name: "mcp__argus__update_settings",
    input: {},
    result_blocks: [{ type: "text", text }],
    status: "done",
    ...extra,
  };
}

describe("parseAssistantChangeResult", () => {
  it("reads an older host's settings result as an undoable settings update", () => {
    expect(parseAssistantChangeResult(RESULT)).toEqual({
      id: "c1",
      kind: "setting",
      action: "update",
      scope: "app",
      subject: null,
      line: null,
      undoable: true,
      catchUp: null,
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

  it("reads a blueprint change", () => {
    const change = parseAssistantChangeResult(
      JSON.stringify({
        change_id: "b1",
        kind: "blueprint",
        action: "update",
        subject: "Mac app",
        scope: null,
        repo_root: null,
        undoable: true,
        deltas: [{ key: "instructions", after: "Rewritten" }],
      }),
    );
    expect(change).toMatchObject({
      kind: "blueprint",
      subject: "Mac app",
      rows: [{ key: "instructions", before: null, after: "Rewritten" }],
    });
    expect(assistantChangeTitle(change!)).toBe("Edited blueprint");
    expect(assistantChangeTitle({ ...change!, action: "run" })).toBe(
      "Started a project",
    );
  });

  it("reads a widget change", () => {
    const change = parseAssistantChangeResult(
      JSON.stringify({
        change_id: "w1",
        kind: "widget",
        action: "approve",
        subject: "PRs to review",
        scope: null,
        repo_root: null,
        undoable: true,
        deltas: [{ key: "command", after: "gh pr list (in argus)" }],
      }),
    );
    expect(change).toMatchObject({ kind: "widget", action: "approve" });
    expect(assistantChangeTitle(change!)).toBe("Approved command");
    expect(assistantChangeTitle({ ...change!, action: "create" })).toBe(
      "Created widget",
    );
  });

  it("reads an automation change, before-less rows without a before", () => {
    const change = parseAssistantChangeResult(
      JSON.stringify({
        change_id: "c2",
        kind: "automation",
        action: "disable",
        subject: "Nightly triage",
        scope: null,
        repo_root: null,
        undoable: true,
        deltas: [
          { key: "enabled", before: true, after: false },
          { key: "schedule", after: "Every weekday at 09:00" },
        ],
      }),
    );
    expect(change).toEqual({
      id: "c2",
      kind: "automation",
      action: "disable",
      scope: null,
      subject: "Nightly triage",
      line: null,
      undoable: true,
      catchUp: null,
      rows: [
        { key: "enabled", label: "Enabled", before: "On", after: "Off" },
        {
          key: "schedule",
          label: "Schedule",
          before: null,
          after: "Every weekday at 09:00",
        },
      ],
    });
    expect(change && assistantChangeTitle(change)).toBe("Paused automation");
  });

  it("reads a teammate change", () => {
    const change = parseAssistantChangeResult(
      JSON.stringify({
        change_id: "c3",
        kind: "automation",
        action: "move",
        subject: "Release notes",
        scope: null,
        repo_root: null,
        undoable: true,
        deltas: [{ key: "teammate", before: "None", after: "Ada" }],
      }),
    );
    expect(change && assistantChangeTitle(change)).toBe("Moved to a teammate");
    const teammate = parseAssistantChangeResult(
      JSON.stringify({
        change_id: "c4",
        kind: "teammate",
        action: "add_job",
        subject: "Ada",
        scope: null,
        repo_root: null,
        undoable: true,
        deltas: [{ key: "job", after: "Release notes" }],
      }),
    );
    expect(teammate).toMatchObject({
      kind: "teammate",
      subject: "Ada",
      rows: [
        { key: "job", label: "Job", before: null, after: "Release notes" },
      ],
    });
    expect(teammate && assistantChangeTitle(teammate)).toBe("Added a job");
  });

  it("keeps a teammate's self-change line and its follow action", () => {
    const change = parseAssistantChangeResult(
      JSON.stringify({
        change_id: "c6",
        kind: "teammate",
        action: "follow",
        subject: "Feedback Watcher",
        scope: null,
        repo_root: null,
        deltas: [{ key: "following", after: "#checkout-feedback" }],
        line: "Now following #checkout-feedback until 29 Dec",
        undoable: true,
      }),
    );
    expect(change).toMatchObject({
      action: "follow",
      line: "Now following #checkout-feedback until 29 Dec",
    });
    expect(change && assistantChangeTitle(change)).toBe("Followed");
    const unfollow = parseAssistantChangeResult(
      JSON.stringify({
        change_id: "c7",
        kind: "teammate",
        action: "unfollow",
        deltas: [],
        line: "",
      }),
    );
    expect(unfollow).toMatchObject({ action: "unfollow", line: null });
  });

  it("offers Catch up until its run starts, then links to it", () => {
    const follow = parseAssistantChangeResult(
      JSON.stringify({
        change_id: "c8",
        kind: "teammate",
        action: "follow",
        subject: "Feedback Watcher",
        deltas: [{ key: "following", after: "#feedback" }],
        line: "Now following #feedback until 29 Dec",
        undoable: true,
        catch_up: { automation_id: "a1", follow_ids: ["f1"], run_id: null },
      }),
    );
    expect(follow?.catchUp).toEqual({
      automation_id: "a1",
      follow_ids: ["f1"],
      run_id: null,
    });
    expect(assistantCatchUpOffer(follow?.catchUp, false)).toEqual({
      state: "offer",
    });
    // Started: the live change (or the run's own line) carries the run.
    expect(
      assistantCatchUpOffer(
        { automation_id: "a1", follow_ids: ["f1"], run_id: "r1" },
        false,
      ),
    ).toEqual({ state: "started", automationId: "a1", runId: "r1" });
    expect(assistantCatchUpOffer(follow?.catchUp, true)).toBeNull();
    expect(parseAssistantChangeResult(RESULT)?.catchUp).toBeNull();
    expect(assistantCatchUpOffer(null, false)).toBeNull();
  });

  it("keeps a run that can't be undone", () => {
    const change = parseAssistantChangeResult(
      JSON.stringify({
        change_id: "c5",
        kind: "automation",
        action: "run",
        subject: "Nightly triage",
        scope: null,
        repo_root: null,
        undoable: false,
        deltas: [],
      }),
    );
    expect(change).toMatchObject({ undoable: false, rows: [] });
    expect(change && assistantChangeTitle(change)).toBe("Started a run");
  });

  it("rejects anything that isn't a change", () => {
    expect(parseAssistantChangeResult("Unknown setting: foo")).toBeNull();
    expect(parseAssistantChangeResult("{}")).toBeNull();
    expect(
      parseAssistantChangeResult(
        JSON.stringify({ change_id: "c", scope: "app", deltas: [{}] }),
      ),
    ).toBeNull();
  });
});

describe("assistantChangeOf", () => {
  it("reads a successful update_settings call", () => {
    expect(assistantChangeOf(call())?.id).toBe("c1");
  });

  it("reads any Argus tool whose result is a change", () => {
    expect(
      assistantChangeOf(
        call(
          { name: "mcp__argus__delete_automation" },
          JSON.stringify({
            change_id: "c6",
            kind: "automation",
            action: "delete",
            subject: "Nightly triage",
            deltas: [],
          }),
        ),
      ),
    ).toMatchObject({ id: "c6", action: "delete" });
  });

  it("leaves a confirmation prompt as a normal tool row", () => {
    expect(
      assistantChangeOf(
        call(
          { name: "mcp__argus__delete_automation" },
          "Ask the user to confirm deleting Nightly triage, then call again with confirm: true.",
        ),
      ),
    ).toBeNull();
    expect(
      assistantChangeOf(
        call(
          { name: "mcp__argus__delete_teammate" },
          JSON.stringify({ needs_confirmation: true, deltas: [] }),
        ),
      ),
    ).toBeNull();
  });

  it("ignores failures, unfinished calls and other tools", () => {
    expect(assistantChangeOf(call({ is_error: true }))).toBeNull();
    expect(assistantChangeOf(call({ status: "running" }))).toBeNull();
    expect(assistantChangeOf(call({ name: "Read" }))).toBeNull();
    expect(assistantChangeOf(call({ name: "mcp__other__x" }))).toBeNull();
    expect(assistantChangeOf(call({ result_blocks: [] }))).toBeNull();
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
    expect(
      assistantChangeTitle({
        kind: "setting",
        action: "update",
        scope: "project",
      }),
    ).toBe("Project Settings");
  });
});
