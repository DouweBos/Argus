import type { TeammateThread } from "@argus/remote-protocol";
import { describe, expect, it } from "vitest";
import { slackPostMessage, slackPostsOf, slackPostTs } from "./slackPosts";

const post = { ts: "1720000000.000100", text: "Restarted `api-2`.", at: 42, edited_at: null };

const thread = (patch: Partial<TeammateThread>): TeammateThread => ({
  id: "t",
  teammate_id: "tm",
  surface: "slack",
  title: "t",
  agent_id: "a",
  created_at: 0,
  last_opened_at: 0,
  archived: false,
  ...patch,
});

describe("slackPostsOf", () => {
  it("is a Slack thread's posts", () => {
    expect(slackPostsOf(thread({ slack_posts: [post] }))).toEqual([post]);
  });

  it("is empty elsewhere and on older computers", () => {
    expect(slackPostsOf(thread({ surface: "linear", slack_posts: [post] }))).toEqual([]);
    expect(slackPostsOf(thread({}))).toEqual([]);
    expect(slackPostsOf(null)).toEqual([]);
  });
});

describe("slackPostMessage", () => {
  it("is a reply from the teammate at the post's time that maps back to its ts", () => {
    const m = slackPostMessage(post);
    expect(m).toMatchObject({ role: "assistant", text_blocks: ["Restarted `api-2`."], timestamp: 42 });
    expect(slackPostTs(m)).toBe(post.ts);
    expect(slackPostTs({ ...m, id: "real" })).toBeNull();
  });
});
