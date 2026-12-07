import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@argus/claude-accounts/accounts", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  resolveAccountForSession: () => "personal",
  envForAccount: () => ({ ...process.env }),
  getClaudeAccount: () => undefined,
}));
vi.mock("../telemetry/telemetry", () => ({ capture: vi.fn() }));
vi.mock("./spawnStamp", () => ({ spawnConfigStamp: async () => "stamp" }));

const { appState } = await import("../../state");
const { addHostEventSink } = await import("@argus/host/bus");
const { startAgent } = await import("./agentService");
const { resetDrafts } = await import("./conversation/drafts");
const { fakeClaude } = await import("./agentService.testkit");

describe("a streamed reply", () => {
  let fake: ReturnType<typeof fakeClaude>;
  let seen: [string, unknown][];
  let untap: () => void;

  beforeEach(() => {
    fake = fakeClaude();
    seen = [];
    untap = addHostEventSink((channel, args) => {
      if (/^agent:(event|draft):/.test(channel)) {
        seen.push([channel.split(":")[1]!, args[0]]);
      }
    });
  });

  afterEach(() => {
    untap();
    resetDrafts();
    vi.useRealTimers();
    appState.agents.clear();
    appState.sessions.clear();
  });

  it("drafts its deltas, keeps them out of the stream, and clears when the message lands", async () => {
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

    partial({
      type: "content_block_start",
      index: 0,
      content_block: { type: "text", text: "" },
    });
    partial({
      type: "content_block_delta",
      index: 0,
      delta: { type: "text_delta", text: "Hi" },
    });
    vi.advanceTimersByTime(60);
    handle.line({
      type: "assistant",
      parent_tool_use_id: null,
      message: { id: "msg_1", content: [{ type: "text", text: "Hi" }] },
    });
    partial({ type: "content_block_stop", index: 0 });

    const draft = {
      agentId: id,
      draft: { id: "msg_1:0", kind: "text", offset: 0, text: "Hi" },
    };
    expect(seen.filter(([kind]) => kind === "draft")).toEqual([
      ["draft", draft],
      ["draft", { agentId: id, draft: null }],
    ]);
    expect(
      seen.some(
        ([kind, line]) =>
          kind === "event" && String(line).includes("stream_event"),
      ),
    ).toBe(false);
  });
});
