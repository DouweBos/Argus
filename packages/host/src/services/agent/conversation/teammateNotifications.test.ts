import type { RemoteNotificationPayload } from "../../notifications/broadcast";
import type { Session } from "../../session/models";
import type { AgentInfo } from "../models";
import type { ConversationDutyRun } from "@argus/conversation/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emitHostEvent, resetHostEventSinks } from "@argus/host/bus";
import { appState } from "../../../state";

const shown = vi.hoisted(() => ({
  generic: [] as unknown[],
  presented: [] as RemoteNotificationPayload[],
}));
const captured = vi.hoisted(() => [] as [string, unknown][]);
const markedRead = vi.hoisted(() => [] as string[]);

vi.mock("../agentService", () => ({
  sendAgentMessage: () => undefined,
  interruptAgent: async () => undefined,
}));
vi.mock("../chatHistory", () => ({ saveConversation: () => undefined }));
vi.mock("../checkpoints", () => ({
  createCheckpoint: async () => ({ id: "cp1" }),
  recordTurnEnd: async () => undefined,
}));
vi.mock("../../llm/titleGenerator", () => ({
  generateChatTitle: async () => "Title",
}));
vi.mock("../../llm/followUps", () => ({ generateFollowUps: async () => null }));
vi.mock("../../appSettings/store", () => ({
  loadAppSettings: () => ({ follow_up_suggestions: false }),
}));
vi.mock("../../telemetry/telemetry", () => ({
  capture: (event: string, props: unknown) => captured.push([event, props]),
}));
vi.mock("../../teammate/summaries", () => ({
  markTeammateReportsRead: (id: string) => markedRead.push(id),
}));
vi.mock("../../notifications/osNotification", () => ({
  showAgentNotification: (input: unknown) => {
    shown.generic.push(input);

    return false;
  },
  presentNotification: (payload: RemoteNotificationPayload) => {
    shown.presented.push(payload);

    return false;
  },
}));

const { startHostConversations, stopHostConversations } =
  await import("./hostDriver");
const { resetLive } = await import("@argus/conversation/live");
const { recordUserMessage } = await import("./folded");
const { forgetAgent } = await import("../forget");
const { registerThreadSession, forgetThreadSession, threadSessionId } =
  await import("../../teammate/threadSessions");
const { setViewingSession } = await import("../warmPolicy");

const AGENT = "teammate-th1";
const SESSION = threadSessionId("th1");

function addThread(surface: "direct" | "slack" = "direct"): void {
  appState.sessions.set(SESSION, {
    id: SESSION,
    kind: "automation_host",
    repo_root: "/teammates/ada/th1",
    branch: "",
    display_name: "Ada",
  } as unknown as Session);
  registerThreadSession(SESSION, "ada", "th1", surface);
  appState.agents.set(AGENT, {
    agentId: AGENT,
    sessionId: SESSION,
    parentAgentId: null,
    runner: { id: "claude-code" },
    status: "idle",
  } as never);
  emitHostEvent("agent:started", {
    agent_id: AGENT,
    session_id: SESSION,
    status: "idle",
    parent_agent_id: null,
    created_at: 0,
    model: null,
    runner_id: "claude-code",
  } satisfies Partial<AgentInfo>);
}

function line(event: unknown): void {
  emitHostEvent(`agent:event:${AGENT}`, JSON.stringify(event));
}

function turn(
  prompt: string,
  reply: string | null,
  opts: { failed?: boolean; dutyRun?: ConversationDutyRun } = {},
): void {
  if (opts.dutyRun) {
    recordUserMessage(AGENT, prompt, { dutyRun: opts.dutyRun });
  } else {
    emitHostEvent(`agent:remote-message:${AGENT}`, { message: prompt });
  }
  line({ type: "system", subtype: "init", model: "opus", session_id: "c1" });
  if (reply !== null) {
    line({
      type: "assistant",
      message: { content: [{ type: "text", text: reply }], model: "opus" },
    });
  }
  line({
    type: "result",
    subtype: opts.failed ? "error" : "success",
    duration_ms: 1_500,
  });
  emitHostEvent(`agent:status:${AGENT}`, "idle");
}

describe("teammate message notifications", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetHostEventSinks();
    startHostConversations();
  });

  afterEach(() => {
    stopHostConversations();
    setViewingSession(null);
    forgetAgent(AGENT);
    forgetThreadSession(SESSION);
    appState.sessions.delete(SESSION);
    resetLive();
    shown.generic.length = 0;
    shown.presented.length = 0;
    captured.length = 0;
    markedRead.length = 0;
    vi.useRealTimers();
  });

  it("notifies a short reply as a message from the teammate, routed to its chat", async () => {
    addThread();
    turn("how did it go?", "## All green\n\nEvery check passed.");
    await vi.advanceTimersByTimeAsync(100);

    expect(shown.presented).toEqual([
      {
        agent_id: AGENT,
        session_id: SESSION,
        tool_use_id: null,
        kind: "finished",
        title: "Ada",
        body: "All green",
        teammate_id: "ada",
        thread_id: "th1",
        actions: [],
      },
    ]);
    expect(captured).toContainEqual([
      "teammate_message_notified",
      { duty: false, failed: false },
    ]);
  });

  it("never also sends the generic agent-finished alert", async () => {
    addThread();
    turn("hi", "Hello!");
    await vi.advanceTimersByTimeAsync(100);

    expect(shown.presented).toHaveLength(1);
    expect(shown.generic).toEqual([]);
  });

  it("names the duty and how it went on a duty report", async () => {
    addThread();
    turn("[Argus] report", "Nightly triage found 3 flaky tests.", {
      dutyRun: {
        automationId: "auto1",
        automationName: "Nightly triage",
        runId: "r1",
        status: "failed",
      },
    });
    await vi.advanceTimersByTimeAsync(100);

    expect(shown.presented[0]).toMatchObject({
      title: "Ada - Nightly triage failed",
      body: "Nightly triage found 3 flaky tests.",
    });
  });

  it("still notifies a failed turn, as a failure", async () => {
    addThread();
    turn("hi", null, { failed: true });
    await vi.advanceTimersByTimeAsync(100);

    expect(shown.presented[0]).toMatchObject({
      kind: "failed",
      title: "Ada",
      body: "Couldn't finish replying",
    });
  });

  it("stays quiet while a device has that chat open", async () => {
    addThread();
    setViewingSession(SESSION, { local: false });
    turn("hi", "Hello!");
    await vi.advanceTimersByTimeAsync(100);

    expect(shown.presented).toEqual([]);
    expect(markedRead).toEqual(["ada"]);
  });

  it("still tells you when only this machine's app, in the background, has the chat open", async () => {
    addThread();
    setViewingSession(SESSION, { local: true });
    turn("hi", "Hello!");
    await vi.advanceTimersByTimeAsync(100);

    expect(shown.presented).toHaveLength(1);
  });

  it("leaves threads another surface is having alone", async () => {
    addThread("slack");
    turn("hi from slack", "Hello!");
    await vi.advanceTimersByTimeAsync(100);

    expect(shown.presented).toEqual([]);
    expect(shown.generic).toEqual([]);
  });
});
