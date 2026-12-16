import { describe, expect, it, vi } from "vitest";

vi.mock("../../slack/store", () => ({
  listSlackWorkspaces: () => [{ identity: { teamId: "T1", botName: "argus" } }],
}));
const api = {
  channelInfo: vi.fn(() =>
    Promise.resolve({ name: "rn-feedback", isMember: true }),
  ),
  threadReplies: vi.fn(() =>
    Promise.resolve([
      { ts: "1.0", text: ":thread: RN details tabs feedback :thread:\nmore" },
    ]),
  ),
};
vi.mock("../../slack/service", () => ({ slackApiFor: () => api }));

const { parseFollowLink } = await import("./links");
const { resolveFollowLink } = await import("./resolve");

describe("resolveFollowLink", () => {
  it("titles a Slack thread with its emoji rendered, never a raw shortcode", async () => {
    const tree = await resolveFollowLink(
      parseFollowLink("https://acme.slack.com/archives/C123/p1700000000123456"),
    );

    expect(tree.follow.title).toBe("🧵 RN details tabs feedback 🧵");
  });

  it("falls back to the channel when the first line is only custom emoji", async () => {
    api.threadReplies.mockResolvedValueOnce([
      { ts: "1.0", text: ":party-parrot:" },
    ]);
    const tree = await resolveFollowLink(
      parseFollowLink("https://acme.slack.com/archives/C123/p1700000000123456"),
    );

    expect(tree.follow.title).toBe("Thread in #rn-feedback");
  });
});

describe("cleanFollowTitles", () => {
  it("renders a thread followed before emoji rendered, and leaves the rest", async () => {
    const { cleanFollowTitles } = await import("../../automation/followList");
    const follow = {
      id: "f",
      kind: "slack_thread" as const,
      url: "u",
      ref: {},
      title: "RN details tabs feedback :thread:",
      reason: "r",
      parent_id: null,
      via: null,
      added_at: 0,
      ends_at: null,
      ended_at: null,
      feature_terms: [],
      unreachable: null,
    };
    const pr = { ...follow, kind: "pull_request" as const, title: "Fix :bug:" };

    expect(cleanFollowTitles([follow, pr]).map((f) => f.title)).toEqual([
      "RN details tabs feedback 🧵",
      "Fix :bug:",
    ]);
  });
});
