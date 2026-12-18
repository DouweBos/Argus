import type { AgentTranscriptDelta } from "@argus/remote-protocol";
import { EventPayloads } from "@argus/remote-protocol";
import { describe, expect, it } from "vitest";
import { emptyConversation, withNote, withUserMessage } from "./reducer";
import { toRemoteMessage, toRemoteTranscriptDelta } from "./transcript";

const delta: AgentTranscriptDelta = {
  agentId: "a1",
  epoch: "e1",
  revision: 3,
  total: 3,
  ops: [
    {
      op: "update",
      index: 0,
      message: {
        id: "m0",
        role: "assistant",
        textBlocks: ["hi"],
        toolCalls: [
          {
            id: "t1",
            name: "Read",
            input: {},
            result: [
              {
                type: "image",
                source: {
                  type: "base64",
                  media_type: "image/png",
                  data: "AAAA",
                },
              },
            ],
          },
        ],
        timestamp: 1,
      },
    },
    {
      op: "append",
      index: 1,
      // Thinking-only bookkeeping: hidden from viewers.
      message: {
        id: "m1",
        role: "assistant",
        textBlocks: [""],
        toolCalls: [],
        timestamp: 2,
      },
    },
    { op: "remove", index: 2, id: "m2" },
  ],
};

describe("toRemoteTranscriptDelta", () => {
  it("maps upserts to remote messages with lazy image refs", () => {
    const out = toRemoteTranscriptDelta(delta, {
      title: "Fix it",
      todos: null,
      pendingToolName: null,
    });

    expect(EventPayloads["agent.transcript"].safeParse(out).success).toBe(true);
    expect(out.messages.map((m) => m.id)).toEqual(["m0"]);
    expect(out.messages[0]?.tool_calls[0]?.result_blocks).toEqual([
      { type: "image", image_id: "m0:t1:0", media_type: "image/png" },
    ]);
    expect(out.removed_ids).toEqual(["m1", "m2"]);
    expect(out.title).toBe("Fix it");
    expect(out.model).toBeNull();
  });

  it("builds each delta once for every connection", () => {
    expect(toRemoteTranscriptDelta(delta, {})).toBe(
      toRemoteTranscriptDelta(delta, {}),
    );
  });
});

describe("toRemoteMessage", () => {
  it("forwards a recognized command", () => {
    const out = toRemoteMessage({
      id: "m1",
      role: "user",
      textBlocks: ["/compact keep the plan"],
      command: { name: "compact", args: "keep the plan" },
    });
    expect(out.command).toEqual({ name: "compact", args: "keep the plan" });
    expect(
      toRemoteMessage({ id: "m2", role: "user", textBlocks: ["hi"] }),
    ).not.toHaveProperty("command");
  });

  it("forwards who sent a message and the link to where they sent it", () => {
    const out = toRemoteMessage({
      id: "m1",
      role: "user",
      textBlocks: ["fix it"],
      author: "Linear",
      authorUrl: "https://linear.app/x/ENG-1#comment-c1",
    });
    expect(out).toMatchObject({
      author: "Linear",
      author_url: "https://linear.app/x/ENG-1#comment-c1",
    });
  });

  it("forwards a background call's progress", () => {
    const out = toRemoteMessage({
      id: "m",
      role: "assistant",
      toolCalls: [
        {
          id: "a",
          name: "Agent",
          result: "Async agent launched",
          background: { status: "completed", startedAt: 5, durationMs: 60_000 },
        },
      ],
    });
    expect(out.tool_calls[0]?.background).toEqual({
      status: "completed",
      started_at: 5,
      duration_ms: 60_000,
    });
  });
});

describe("notes", () => {
  it("carries a muted note to the wire as a system message", () => {
    const conv = withNote(emptyConversation(), "Continuing at 14:00", "limit");
    const out = toRemoteMessage(conv.messages[0]);
    expect(out).toMatchObject({
      role: "system",
      text_blocks: ["Continuing at 14:00"],
      note: { kind: "limit" },
    });
  });

  it("carries where a note opens", () => {
    const conv = withNote(
      emptyConversation(),
      "Sent to @ci-fixer",
      "info",
      "/teammates/t-ci/threads/th-1?message=m-1",
    );
    expect(toRemoteMessage(conv.messages[0]).note).toEqual({
      kind: "info",
      route: "/teammates/t-ci/threads/th-1?message=m-1",
    });
  });
});

describe("teammate mentions", () => {
  it("carries the teammates a user message named", () => {
    const conv = withUserMessage(emptyConversation(), "@ci-fixer why?", {
      teammates: [{ handle: "ci-fixer", teammateId: "t-ci" }],
    });
    expect(toRemoteMessage(conv.messages[0]).teammates).toEqual([
      { handle: "ci-fixer", teammate_id: "t-ci" },
    ]);
  });
});
