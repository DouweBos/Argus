import type { Session } from "../../session/models";
import type { AgentSession } from "../models";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emitHostEvent, resetHostEventSinks } from "@argus/host/bus";
import { appState } from "../../../state";
import { listQueue } from "../messageQueue";

const sent = vi.hoisted(() => [] as string[]);
const captured = vi.hoisted(() => [] as [string, unknown][]);

vi.mock("../agentService", () => ({
  sendAgentMessage: (_agentId: string, text: string) => {
    sent.push(text);
  },
  restoreAgentAtTurn: async () => ({ claude_session_id: null }),
}));
vi.mock("../chatHistory", () => ({ saveConversation: () => undefined }));
vi.mock("../checkpoints", () => ({
  createCheckpoint: async () => ({ id: "cp1" }),
  restoreCheckpoint: async () => undefined,
  recordTurnEnd: () => undefined,
}));
vi.mock("../../llm/titleGenerator", () => ({
  generateChatTitle: async () => "A title",
}));
vi.mock("../../notifications/osNotification", () => ({
  showAgentNotification: () => false,
}));
vi.mock("../../telemetry/telemetry", () => ({
  capture: (name: string, props: unknown) => {
    captured.push([name, props]);
  },
}));

const { startHostConversations, stopHostConversations } =
  await import("./hostDriver");
const actions = await import("./actions");
const { recordRunnerSwitch } = await import("./folded");
const { liveConversation, resetLive } =
  await import("@argus/conversation/live");

const AGENT = "agent-1";

function addAgent(): void {
  appState.sessions.set("s1", {
    id: "s1",
    repo_root: "/repo",
    branch: "b",
    description: "",
  } as unknown as Session);
  appState.agents.set(AGENT, {
    agentId: AGENT,
    sessionId: "s1",
    parentAgentId: null,
    runner: {
      id: "claude-code",
      displayName: "Claude Code",
      capabilities: () => ({}),
    },
    status: "idle",
    inflightPrompts: 0,
    model: "opus",
    effort: null,
  } as unknown as AgentSession);
  emitHostEvent("agent:started", {
    agent_id: AGENT,
    session_id: "s1",
    status: "idle",
    parent_agent_id: null,
    created_at: 0,
    model: null,
    runner_id: "claude-code",
  });
}

function agent(): AgentSession {
  return appState.agents.get(AGENT)!;
}

function line(event: unknown): void {
  emitHostEvent(`agent:event:${AGENT}`, JSON.stringify(event));
}

function reply(text: string): void {
  line({
    type: "assistant",
    message: {
      content: [{ type: "text", text }],
      model: "opus",
      usage: { input_tokens: 1, output_tokens: 1 },
    },
  });
}

function endTurn(): void {
  emitHostEvent(`agent:status:${AGENT}`, "idle");
}

function messages() {
  return liveConversation(AGENT)?.messages ?? [];
}

async function turn(text: string, answer: string): Promise<void> {
  await actions.submitAgentMessage(AGENT, { text });
  reply(answer);
  endTurn();
}

describe("replying to a message", () => {
  beforeEach(() => {
    resetHostEventSinks();
    startHostConversations();
    addAgent();
  });

  afterEach(() => {
    stopHostConversations();
    resetLive();
    resetHostEventSinks();
    appState.agents.clear();
    appState.sessions.clear();
    appState.agentQueues.clear();
    sent.length = 0;
    captured.length = 0;
  });

  it("quotes the earlier message to the agent and keeps the reference on the bubble", async () => {
    await turn("plan it", "Step one\nStep two");
    const quoted = messages().find((m) => m.role === "assistant")!;

    await actions.submitAgentMessage(AGENT, {
      text: "do step two first",
      quote: { messageId: quoted.id, text: "Step two" },
    });

    expect(sent.at(-1)).toBe(
      "Replying to your earlier message:\n\n> Step two\n\ndo step two first",
    );
    const bubble = messages().at(-1)!;
    expect(bubble.textBlocks).toEqual(["do step two first"]);
    expect(bubble.quote).toEqual({
      messageId: quoted.id,
      role: "assistant",
      text: "Step two",
    });
    expect(captured).toContainEqual([
      "agent_message_quoted",
      { quoted_role: "assistant" },
    ]);
  });

  it("marks every quoted line, blank ones too", async () => {
    await turn("plan it", "a\n\nb");
    const mine = messages().find((m) => m.role === "user")!;

    await actions.submitAgentMessage(AGENT, {
      text: "again",
      quote: { messageId: mine.id, text: "a\n\nb" },
    });

    expect(sent.at(-1)).toBe(
      "Replying to my earlier message:\n\n> a\n>\n> b\n\nagain",
    );
  });

  it("carries the quote through the queue", async () => {
    await turn("plan it", "Step one");
    const quoted = messages().find((m) => m.role === "assistant")!;
    await actions.submitAgentMessage(AGENT, { text: "busy now" });

    await actions.submitAgentMessage(AGENT, {
      text: "then this",
      quote: { messageId: quoted.id, text: "Step one" },
    });
    expect(listQueue(AGENT)[0]).toMatchObject({
      display_text: "then this",
      quote: { messageId: quoted.id, role: "assistant" },
    });

    reply("ok");
    endTurn();
    await vi.waitFor(() =>
      expect(messages().at(-1)?.textBlocks).toEqual(["then this"]),
    );
    expect(messages().at(-1)?.quote?.messageId).toBe(quoted.id);
    expect(sent.at(-1)).toContain("> Step one");
  });

  it("refuses a quote of a message that isn't in the chat", async () => {
    await expect(
      actions.submitAgentMessage(AGENT, {
        text: "hm",
        quote: { messageId: "gone", text: "x" },
      }),
    ).rejects.toBe("The message you replied to is no longer in this chat.");
    expect(sent).toEqual([]);
  });
});

describe("model and effort markers", () => {
  beforeEach(() => {
    resetHostEventSinks();
    startHostConversations();
    addAgent();
  });

  afterEach(() => {
    stopHostConversations();
    resetLive();
    resetHostEventSinks();
    appState.agents.clear();
    appState.sessions.clear();
    appState.agentQueues.clear();
    sent.length = 0;
  });

  it("adds a divider ahead of a turn on another model or effort", async () => {
    await turn("one", "a");
    agent().model = "sonnet";
    agent().effort = "low";
    await turn("two", "b");

    const divider = messages().find((m) => m.change);
    expect(divider).toMatchObject({
      role: "system",
      change: {
        model: { from: "opus", to: "sonnet" },
        effort: { from: null, to: "low" },
      },
    });
    const roles = messages().map((m) => (m.change ? "change" : m.role));
    expect(roles).toEqual(["user", "assistant", "change", "user", "assistant"]);
  });

  it("adds none when nothing changed, or on the first turn", async () => {
    await turn("one", "a");
    await turn("two", "b");

    expect(messages().some((m) => m.change)).toBe(false);
  });

  it("collapses changes made between two turns into one divider against the last turn", async () => {
    await turn("one", "a");
    agent().model = "sonnet";
    agent().model = "haiku";
    agent().model = "opus";
    await turn("two", "b");

    expect(messages().some((m) => m.change)).toBe(false);
  });

  it("after a runner switch, starts again from the new runner's settings", async () => {
    await turn("one", "a");
    agent().model = "gpt-5.5";
    recordRunnerSwitch(AGENT, "codex", {
      runner: { from: "Claude Code", to: "Codex" },
      model: { from: "opus", to: "gpt-5.5" },
    });
    await turn("two", "b");

    const dividers = messages().filter((m) => m.change);
    expect(dividers).toHaveLength(1);
    expect(dividers[0]!.textBlocks).toEqual([
      "Switched to Codex from Claude Code",
    ]);
  });
});

describe("a runner switch under way", () => {
  beforeEach(() => {
    resetHostEventSinks();
    startHostConversations();
    addAgent();
  });

  afterEach(() => {
    stopHostConversations();
    resetLive();
    resetHostEventSinks();
    appState.agents.clear();
    appState.sessions.clear();
    appState.agentQueues.clear();
    sent.length = 0;
  });

  it("queues a send behind it, and lets it go once the switch is done", async () => {
    const { setPendingRunnerSwitch, clearPendingRunnerSwitch } =
      await import("../runnerHandoff/switchPending");
    const { announceQueue } = await import("../messageQueue");
    setPendingRunnerSwitch(AGENT, { runnerId: "codex", model: null });

    await expect(
      actions.submitAgentMessage(AGENT, { text: "after the switch" }),
    ).resolves.toEqual({ queued: true });
    expect(sent).toEqual([]);

    clearPendingRunnerSwitch(AGENT);
    announceQueue(AGENT);
    await vi.waitFor(() => expect(sent).toEqual(["after the switch"]));
  });
});
