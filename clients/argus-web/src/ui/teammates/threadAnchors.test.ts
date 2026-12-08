import type { TeammateThread } from "@argus/remote-protocol";
import { describe, expect, it } from "vitest";
import type { RemoteMessage } from "../../lib/protocol";
import {
  anchoredThreads,
  anchorMessage,
  anchorThreadId,
  threadReplyLabel,
} from "./threadAnchors";

const thread = (id: string, patch: Partial<TeammateThread> = {}): TeammateThread => ({
  id,
  teammate_id: "tm",
  surface: "slack",
  title: id,
  agent_id: `agent-${id}`,
  created_at: 0,
  last_opened_at: 0,
  archived: false,
  anchor: { text: `${id} text`, author: "Sam", author_url: null, at: 10 },
  ...patch,
});

const msg = (id: string, timestamp?: number): RemoteMessage => ({
  id,
  role: "assistant",
  text_blocks: [id],
  tool_calls: [],
  timestamp,
});

describe("anchoredThreads", () => {
  it("is the live Slack, Linear and handoff threads with an anchor, oldest first", () => {
    const threads = [
      thread("main", { surface: "direct", main: true }),
      thread("earlier", { surface: "direct" }),
      thread("late", { anchor: { text: "", author: null, author_url: null, at: 30 } }),
      thread("linear", { surface: "linear" }),
      thread("handoff", { surface: "handoff", anchor: { text: "", author: null, author_url: null, at: 20 } }),
      thread("bare", { anchor: null }),
      thread("gone", { archived: true }),
    ];
    expect(anchoredThreads(threads).map((t) => t.id)).toEqual(["linear", "handoff", "late"]);
  });
});

describe("anchorMessage", () => {
  it("is a user message from the anchor's author that maps back to its thread", () => {
    const m = anchorMessage(thread("t1"));
    expect(m).toMatchObject({ role: "user", text_blocks: ["t1 text"], author: "Sam", timestamp: 10 });
    expect(anchorThreadId(m)).toBe("t1");
    expect(anchorThreadId(msg("real"))).toBeNull();
  });

  it("leaves the author off for the engineer here", () => {
    const m = anchorMessage(thread("t", { anchor: { text: "x", author: null, author_url: null, at: 1 } }));
    expect(m.author).toBeUndefined();
  });
});

describe("threadReplyLabel", () => {
  const now = 10 * 60_000;

  it("counts replies and when the last came in", () => {
    expect(threadReplyLabel(thread("t", { reply_count: 3, last_message_at: now - 120_000 }), true, now)).toBe(
      "3 replies · last reply 2m ago",
    );
    expect(threadReplyLabel(thread("t", { reply_count: 1, last_message_at: now - 120_000 }), true, now)).toBe(
      "1 reply · last reply 2m ago",
    );
  });

  it("offers a reply, or a look without control, before anyone answered", () => {
    expect(threadReplyLabel(thread("t"), true, now)).toBe("Reply");
    expect(threadReplyLabel(thread("t", { reply_count: 0 }), false, now)).toBe("View thread");
  });
});
