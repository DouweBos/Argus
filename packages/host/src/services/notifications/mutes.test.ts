import type { Session } from "../session/models";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  dir: "",
  events: [] as [string, unknown][],
  captured: [] as [string, unknown][],
  notified: [] as string[],
  pushed: [] as string[],
}));

vi.mock("../../lib/argusHome", () => ({ argusHomeDir: () => h.dir }));
vi.mock("@argus/host/bus", () => ({
  emitHostEvent: (channel: string, payload: unknown) => {
    h.events.push([channel, payload]);
  },
}));
vi.mock("../telemetry/telemetry", () => ({
  capture: (name: string, props: unknown) => {
    h.captured.push([name, props]);
  },
}));
vi.mock("@argus/host/platform", () => ({
  hostPlatform: () => ({
    isForeground: () => false,
    notificationsSupported: () => true,
    notify: (n: { title: string }) => {
      h.notified.push(n.title);
    },
    focusUi: () => undefined,
  }),
}));
vi.mock("./broadcast", () => ({
  broadcastRemoteNotification: (p: { title: string }) => {
    h.pushed.push(p.title);
  },
  permissionActions: () => [],
}));
vi.mock("../appSettings/store", () => ({ loadAppSettings: () => ({}) }));
vi.mock("../agent/agentService", () => ({
  respondToPermission: () => undefined,
}));
vi.mock("@argus/claude-accounts", () => ({
  switchClaudeAccount: () => undefined,
}));

const { appState } = await import("../../state");
const mutes = await import("./mutes");
const { presentNotification } = await import("./osNotification");

function addSession(id: string, repoRoot: string): void {
  appState.sessions.set(id, {
    id,
    repo_root: repoRoot,
    branch: id,
    description: "",
  } as unknown as Session);
}

function notify(sessionId: string | null): boolean {
  return presentNotification(
    {
      agent_id: "a1",
      session_id: sessionId,
      tool_use_id: null,
      kind: "finished",
      title: `done ${sessionId}`,
      body: "",
      actions: [],
    },
    { showLocal: true },
  );
}

describe("notification mutes", () => {
  beforeEach(() => {
    h.dir = fs.mkdtempSync(path.join(os.tmpdir(), "argus-mutes-"));
    mutes.resetMutesForTests();
    addSession("s1", "/repo/a");
    addSession("s2", "/repo/a");
    addSession("s3", "/repo/b");
  });

  afterEach(() => {
    appState.sessions.clear();
    h.events.length = 0;
    h.captured.length = 0;
    h.notified.length = 0;
    h.pushed.length = 0;
    fs.rmSync(h.dir, { recursive: true, force: true });
  });

  it("silences a muted session's banner and push, and only that session's", () => {
    mutes.setSessionMuted("s1", true);

    expect(notify("s1")).toBe(false);
    expect(notify("s2")).toBe(true);
    expect(h.notified).toEqual(["done s2"]);
    expect(h.pushed).toEqual(["done s2"]);
  });

  it("silences every session of a muted project", () => {
    mutes.setProjectMuted("/repo/a", true);

    notify("s1");
    notify("s2");
    notify("s3");
    notify(null);

    expect(h.notified).toEqual(["done s3", "done null"]);
    expect(mutes.isNotificationMuted("s2")).toBe(true);
  });

  it("tells every client and survives a restart", () => {
    mutes.setSessionMuted("s1", true);
    mutes.setProjectMuted("/repo/b", true);

    expect(h.events).toEqual([
      ["session:updated", { id: "s1", notifications_muted: true }],
      ["project:folders", undefined],
    ]);
    expect(h.captured).toEqual([
      ["notifications_muted", { scope: "session", muted: true }],
      ["notifications_muted", { scope: "project", muted: true }],
    ]);

    mutes.resetMutesForTests();
    expect(mutes.isSessionMuted("s1")).toBe(true);
    expect(mutes.isProjectMuted("/repo/b")).toBe(true);
  });

  it("unmutes, and says nothing when nothing changes", () => {
    mutes.setSessionMuted("s1", true);
    mutes.setSessionMuted("s1", true);
    mutes.setSessionMuted("s1", false);

    expect(h.events).toHaveLength(2);
    expect(notify("s1")).toBe(true);
  });

  it("forgets a deleted session's mute", () => {
    mutes.setSessionMuted("s1", true);
    mutes.forgetMute("session", "s1");
    mutes.resetMutesForTests();

    expect(mutes.isSessionMuted("s1")).toBe(false);
  });

  it("refuses a session it doesn't know", () => {
    expect(() => mutes.setSessionMuted("nope", true)).toThrow();
  });
});
