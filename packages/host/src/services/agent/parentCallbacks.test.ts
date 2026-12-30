import type { AgentSession } from "./models";
import type { Session } from "../session/models";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appState } from "../../state";

const sent = vi.hoisted(() => [] as { agentId: string; text: string }[]);
const notes = vi.hoisted(() => [] as { agentId: string; tool: string }[]);
const events = vi.hoisted(() => [] as { action: string; reason: string }[]);

vi.mock("../telemetry/telemetry", () => ({
  capture: (_name: string, props: { action: string; reason: string }) => {
    events.push(props);
  },
}));
vi.mock("./parentCallbackNote", async (original) => ({
  ...(await original<object>()),
  gitStateLine: async () =>
    "2 commits ahead of main, 0 behind, no uncommitted changes",
}));

const cb = await import("./parentCallbacks");

function installSink(): void {
  cb.setParentCallbackSink({
    send: (agentId, text) => {
      const parent = appState.agents.get(agentId);
      if (!parent || parent.status === "stopped") {
        throw `Agent is not running: ${agentId}`;
      }
      sent.push({ agentId, text });
      parent.status = "running";
    },
    show: (agentId) => {
      notes.push({ agentId, tool: "parent_callback" });
    },
    reattached: async () => undefined,
  });
}
const { durableMetaOf } = await import("./durable");

const PARENT = "parent";

function agent(id: string, extra: Partial<AgentSession> = {}): AgentSession {
  const a = {
    agentId: id,
    sessionId: `s-${id}`,
    parentAgentId: id === PARENT ? null : PARENT,
    runner: { id: "claude-code" },
    status: "idle",
    turnsCompleted: 1,
    inflightPrompts: 0,
    createdAt: 0,
    costUsd: 0,
    handle: { initializeResponse: () => null },
    ...extra,
  } as unknown as AgentSession;
  appState.agents.set(id, a);
  appState.sessions.set(a.sessionId, {
    id: a.sessionId,
    repo_root: "/repo",
    branch: `b-${id}`,
    display_name: `Child ${id}`,
    path: `/wt/${id}`,
  } as unknown as Session);

  return a;
}

async function settle(ms = cb.PARENT_CALLBACK_DEBOUNCE_MS): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
}

describe("parent callbacks", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    installSink();
    agent(PARENT);
  });

  afterEach(() => {
    cb.resetParentCallbacksForTests();
    appState.agents.clear();
    appState.sessions.clear();
    appState.agentPendingPermissions.clear();
    sent.length = 0;
    notes.length = 0;
    events.length = 0;
    vi.useRealTimers();
  });

  it("stays quiet for an unarmed child", async () => {
    agent("a");
    cb.childStopped("a", "idle");
    await settle();
    expect(sent).toEqual([]);
  });

  it("calls an armed child's parent back after the debounce, as a host note", async () => {
    agent("a", { notifyParent: true });
    cb.childStopped("a", "idle");
    await settle(cb.PARENT_CALLBACK_DEBOUNCE_MS - 100);
    expect(sent).toEqual([]);
    await settle(100);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.agentId).toBe(PARENT);
    expect(sent[0]!.text).toContain("An agent you started stopped.");
    expect(sent[0]!.text).toContain("argus://sessions/s-a/agents/a");
    expect(sent[0]!.text).toContain("is idle");
    expect(sent[0]!.text).toContain("2 commits ahead of main");
    expect(sent[0]!.text).toContain("get_agent_result");
    expect(notes).toEqual([{ agentId: PARENT, tool: "parent_callback" }]);
    expect(events).toEqual([{ action: "sent", reason: "idle" }]);
  });

  it("merges children stopping in the same window into one note", async () => {
    agent("a", { notifyParent: true });
    agent("b", { notifyParent: true, status: "running" });
    appState.agentPendingPermissions.set("b", new Map([["tu1", {} as never]]));
    cb.childStopped("a", "idle");
    await settle(2_000);
    cb.childNeedsAnswer("b", "tu1", "AskUserQuestion");
    await settle();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain("2 agents you started stopped.");
    expect(sent[0]!.text).toContain("needs an answer: a question");
    expect(events).toEqual([
      { action: "sent", reason: "idle" },
      { action: "merged", reason: "needs_answer" },
    ]);
  });

  it("drops a child that went back to work before the note went out", async () => {
    const a = agent("a", { notifyParent: true });
    cb.childStopped("a", "idle");
    a.status = "running";
    cb.childRunning("a");
    await settle();
    expect(sent).toEqual([]);
  });

  it("fires once per stop, and again after the child runs and stops", async () => {
    const a = agent("a", { notifyParent: true });
    cb.childStopped("a", "idle");
    await settle();
    cb.childStopped("a", "error");
    await settle();
    expect(sent).toHaveLength(1);
    appState.agents.get(PARENT)!.status = "idle";
    a.status = "running";
    cb.childRunning("a");
    a.status = "idle";
    cb.childStopped("a", "idle");
    await settle();
    expect(sent).toHaveLength(2);
  });

  it("holds the note while the parent is mid-turn and sends it when the turn ends", async () => {
    const parent = appState.agents.get(PARENT)!;
    parent.status = "running";
    agent("a", { notifyParent: true });
    cb.childStopped("a", "idle");
    await settle();
    expect(sent).toEqual([]);
    parent.status = "idle";
    cb.parentFreed(PARENT);
    await settle(0);
    expect(sent).toHaveLength(1);
  });

  it("skips a child the parent is waiting on", async () => {
    agent("a", { notifyParent: true });
    const release = cb.parentWaiting(PARENT, ["a"]);
    cb.childStopped("a", "idle");
    release();
    await settle();
    expect(sent).toEqual([]);
    expect(events).toEqual([{ action: "skipped_waiting", reason: "idle" }]);
  });

  it("skips a child the parent read after it stopped", async () => {
    agent("a", { notifyParent: true });
    cb.childStopped("a", "idle");
    cb.parentRead(PARENT, "a");
    await settle();
    expect(sent).toEqual([]);
    expect(events).toEqual([{ action: "skipped_read", reason: "idle" }]);
  });

  it("ignores a read by an agent that isn't the parent", async () => {
    agent("a", { notifyParent: true });
    cb.childStopped("a", "idle");
    cb.parentRead("someone-else", "a");
    await settle();
    expect(sent).toHaveLength(1);
  });

  it("does nothing beyond skipping when the parent no longer runs", async () => {
    appState.agents.get(PARENT)!.status = "stopped";
    agent("a", { notifyParent: true });
    cb.childStopped("a", "stopped");
    await settle();
    expect(sent).toEqual([]);
    expect(events).toEqual([
      { action: "skipped_parent_gone", reason: "stopped" },
    ]);
  });

  it("re-arms and disarms through send_agent_message", async () => {
    const a = agent("a");
    cb.armParentCallback("a", true);
    expect(a.notifyParent).toBe(true);
    cb.armParentCallback("a", undefined);
    expect(a.notifyParent).toBe(true);
    cb.childStopped("a", "idle");
    cb.armParentCallback("a", false);
    await settle();
    expect(sent).toEqual([]);
  });

  it("opens a new stop once the prompt a note was about is answered", async () => {
    agent("a", { notifyParent: true, status: "running" });
    appState.agentPendingPermissions.set("a", new Map([["tu1", {} as never]]));
    cb.childNeedsAnswer("a", "tu1", "Bash");
    await settle();
    expect(sent[0]!.text).toContain("a permission prompt");
    appState.agentPendingPermissions.delete("a");
    cb.childAnswered("a", "tu1");
    appState.agents.get(PARENT)!.status = "idle";
    appState.agents.get("a")!.status = "idle";
    cb.childStopped("a", "idle");
    await settle();
    expect(sent).toHaveLength(2);
  });

  it("survives a reattach: the arming and whether this stop was handled ride the durable record", async () => {
    const a = agent("a", { notifyParent: true });
    const meta = durableMetaOf(a)!;
    expect(meta.notifyParent).toBe(true);
    expect(meta.parentCallbackDone).toBeUndefined();

    // A new host takes the child back from the record, stopped while it was down.
    appState.agents.delete("a");
    agent("a", {
      notifyParent: meta.notifyParent,
      parentCallbackDone: meta.parentCallbackDone,
    });
    cb.childStopped("a", "idle");
    await settle();
    expect(sent).toHaveLength(1);

    // Already handled before the restart: no second note.
    const handled = durableMetaOf(appState.agents.get("a")!)!;
    expect(handled.parentCallbackDone).toBe(true);
    appState.agents.get(PARENT)!.status = "idle";
    appState.agents.delete("a");
    agent("a", {
      notifyParent: handled.notifyParent,
      parentCallbackDone: handled.parentCallbackDone,
    });
    cb.childStopped("a", "idle");
    await settle();
    expect(sent).toHaveLength(1);
  });
});
