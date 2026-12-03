import { PartialLines } from "@argus/agent-runner/partialLines";
import type { AgentDraftEvent } from "@argus/remote-protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addHostEventSink } from "@argus/host/bus";
import {
  clearDraft,
  currentDraft,
  DRAFT_BATCH_MS,
  isStreamEventLine,
  noteStreamEvent,
  resetDrafts,
  streamsAgentReplies,
} from "./drafts";

const settings: { stream_agent_replies?: boolean } = {};

vi.mock("../../appSettings/store", () => ({
  loadAppSettings: () => settings,
}));

function streamLine(event: object, parent: string | null = null): string {
  return JSON.stringify({
    type: "stream_event",
    event,
    session_id: "s",
    parent_tool_use_id: parent,
    api_message_id: "msg_1",
  });
}

const start = (index: number, type = "text") =>
  streamLine({
    type: "content_block_start",
    index,
    content_block: { type, text: "" },
  });
const text = (index: number, t: string) =>
  streamLine({
    type: "content_block_delta",
    index,
    delta: { type: "text_delta", text: t },
  });

describe("drafts", () => {
  let events: AgentDraftEvent[];
  let untap: () => void;

  beforeEach(() => {
    vi.useFakeTimers();
    events = [];
    untap = addHostEventSink((channel, args) => {
      if (channel === "agent:draft:a1") {
        events.push(args[0] as AgentDraftEvent);
      }
    });
  });

  afterEach(() => {
    untap();
    resetDrafts();
    vi.useRealTimers();
  });

  it("recognises only partial-message lines", () => {
    expect(isStreamEventLine(start(0))).toBe(true);
    expect(isStreamEventLine('{"type":"assistant","message":{}}')).toBe(false);
  });

  it("batches deltas into one append per window, each from where the last left off", () => {
    noteStreamEvent("a1", start(0));
    noteStreamEvent("a1", text(0, "Hel"));
    noteStreamEvent("a1", text(0, "lo"));
    expect(events).toEqual([]);

    vi.advanceTimersByTime(DRAFT_BATCH_MS);
    expect(events).toEqual([
      {
        agentId: "a1",
        draft: { id: "msg_1:0", kind: "text", offset: 0, text: "Hello" },
      },
    ]);

    noteStreamEvent("a1", text(0, " there"));
    vi.advanceTimersByTime(DRAFT_BATCH_MS);
    expect(events[1]?.draft).toEqual({
      id: "msg_1:0",
      kind: "text",
      offset: 5,
      text: " there",
    });
    expect(currentDraft("a1")).toEqual({
      id: "msg_1:0",
      kind: "text",
      offset: 0,
      text: "Hello there",
    });
  });

  it("clears once, dropping a batch the finished message makes moot", () => {
    noteStreamEvent("a1", start(0));
    noteStreamEvent("a1", text(0, "Hi"));
    clearDraft("a1");
    noteStreamEvent("a1", streamLine({ type: "content_block_stop", index: 0 }));
    vi.advanceTimersByTime(DRAFT_BATCH_MS);

    expect(events).toEqual([{ agentId: "a1", draft: null }]);
    expect(currentDraft("a1")).toBeNull();
  });

  it("starts a thinking block under its own id, and ends the draft at a tool call", () => {
    noteStreamEvent("a1", start(0, "thinking"));
    noteStreamEvent(
      "a1",
      streamLine({
        type: "content_block_delta",
        index: 0,
        delta: { type: "thinking_delta", thinking: "Hmm" },
      }),
    );
    vi.advanceTimersByTime(DRAFT_BATCH_MS);
    expect(events[0]?.draft).toMatchObject({ id: "msg_1:0", kind: "thinking" });

    noteStreamEvent("a1", start(1, "tool_use"));
    expect(events[1]).toEqual({ agentId: "a1", draft: null });
  });

  it("ignores a subagent's stream", () => {
    noteStreamEvent(
      "a1",
      streamLine({ type: "content_block_start", index: 0 }, "toolu_1"),
    );
    noteStreamEvent(
      "a1",
      streamLine(
        {
          type: "content_block_delta",
          index: 0,
          delta: { type: "text_delta", text: "x" },
        },
        "toolu_1",
      ),
    );
    vi.advanceTimersByTime(DRAFT_BATCH_MS);

    expect(events).toEqual([]);
  });

  it("drafts what other runners stream through the same lines", () => {
    const partial = new PartialLines();
    for (const line of [
      ...partial.delta("item_1", "text", "Hi"),
      ...partial.delta("item_1", "text", "!"),
    ]) {
      noteStreamEvent("a1", line);
    }
    vi.advanceTimersByTime(DRAFT_BATCH_MS);

    expect(events).toEqual([
      {
        agentId: "a1",
        draft: { id: "item_1:0", kind: "text", offset: 0, text: "Hi!" },
      },
    ]);
  });

  it("streams unless the setting is off", () => {
    delete settings.stream_agent_replies;
    expect(streamsAgentReplies()).toBe(true);
    settings.stream_agent_replies = false;
    expect(streamsAgentReplies()).toBe(false);
  });
});
