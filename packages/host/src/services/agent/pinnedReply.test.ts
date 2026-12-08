import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@argus/claude-accounts/accounts", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  resolveAccountForSession: () => "personal",
  envForAccount: () => ({ ...process.env }),
  getClaudeAccount: () => undefined,
}));
vi.mock("../telemetry/telemetry", () => ({ capture: vi.fn() }));
vi.mock("./spawnStamp", () => ({ spawnConfigStamp: async () => "stamp" }));
vi.mock("../llm/titleGenerator", () => ({
  generateChatTitle: async () => null,
}));

const { appState } = await import("../../state");
const { addHostEventSink, resetHostEventSinks } =
  await import("@argus/host/bus");
const { startAgent } = await import("./agentService");
const { resetDrafts } = await import("./conversation/drafts");
const { recordUserMessage } = await import("./conversation/folded");
const { startHostConversations, stopHostConversations } =
  await import("./conversation/hostDriver");
const { liveConversation, resetLive } =
  await import("@argus/conversation/live");
const { fakeClaude } = await import("./agentService.testkit");

describe("a message sent while a reply streams", () => {
  let fake: ReturnType<typeof fakeClaude>;
  let drafts: unknown[];

  beforeEach(() => {
    fake = fakeClaude();
    drafts = [];
    startHostConversations();
    addHostEventSink((channel, args) => {
      if (channel.startsWith("agent:draft:")) {
        drafts.push((args[0] as { draft: unknown }).draft);
      }
    });
  });

  afterEach(() => {
    stopHostConversations();
    resetHostEventSinks();
    resetDrafts();
    resetLive();
    vi.useRealTimers();
    appState.agents.clear();
    appState.sessions.clear();
  });

  it("keeps the reply above it", async () => {
    const { agent_id: id } = await startAgent("s1");
    const handle = fake.spawns[0]!;
    vi.useFakeTimers();
    const partial = (event: object) =>
      handle.line({
        type: "stream_event",
        event,
        parent_tool_use_id: null,
        api_message_id: "msg_1",
      });
    const assistant = (content: object[]) =>
      handle.line({
        type: "assistant",
        parent_tool_use_id: null,
        message: { id: "msg_1", content },
      });
    const shown = () =>
      liveConversation(id)!.messages.map((m) => [
        m.role,
        m.textBlocks.join(""),
        m.toolCalls.map((c) => c.name).join(""),
      ]);

    partial({ type: "message_start", message: { id: "msg_1" } });
    partial({
      type: "content_block_start",
      index: 0,
      content_block: { type: "text", text: "" },
    });
    partial({
      type: "content_block_delta",
      index: 0,
      delta: { type: "text_delta", text: "Looking" },
    });
    vi.advanceTimersByTime(60);

    recordUserMessage(id, "Also check the tests", {});
    expect(shown()).toEqual([
      ["assistant", "Looking", ""],
      ["user", "Also check the tests", ""],
    ]);
    expect(drafts.at(-1)).toBeNull();

    partial({
      type: "content_block_delta",
      index: 0,
      delta: { type: "text_delta", text: " into it" },
    });
    vi.advanceTimersByTime(60);
    expect(shown()[0]).toEqual(["assistant", "Looking into it", ""]);
    expect(drafts.at(-1)).toBeNull();

    assistant([{ type: "text", text: "Looking into it." }]);
    partial({ type: "content_block_stop", index: 0 });
    assistant([{ type: "tool_use", id: "t1", name: "Read", input: {} }]);
    partial({ type: "message_stop" });

    expect(shown()).toEqual([
      ["assistant", "Looking into it.", ""],
      ["assistant", "", "Read"],
      ["user", "Also check the tests", ""],
    ]);

    handle.line({
      type: "assistant",
      parent_tool_use_id: null,
      message: { id: "msg_2", content: [{ type: "text", text: "Tests too." }] },
    });
    expect(shown().at(-1)).toEqual(["assistant", "Tests too.", ""]);
  });

  it("appends as before when nothing is streaming", async () => {
    const { agent_id: id } = await startAgent("s1");
    const handle = fake.spawns[0]!;
    recordUserMessage(id, "Hi", {});
    handle.line({
      type: "assistant",
      parent_tool_use_id: null,
      message: { id: "msg_1", content: [{ type: "text", text: "Hello" }] },
    });

    expect(liveConversation(id)!.messages.map((m) => m.role)).toEqual([
      "user",
      "assistant",
    ]);
  });
});
