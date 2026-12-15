import { describe, expect, it } from "vitest";
import {
  extendedEnd,
  followDate,
  followEndLabel,
  followGroups,
  followingEmptyMessage,
  isFollowEndingSoon,
  type SignalFollow,
} from "./follows";

const now = new Date(2026, 11, 15, 12, 0).getTime();
const DAY = 86_400_000;

function follow(patch: Partial<SignalFollow> = {}): SignalFollow {
  return {
    id: "f1",
    kind: "pull_request",
    url: "https://github.com/o/r/pull/12",
    title: "New checkout flow",
    reason: "feedback on the new checkout flow",
    feature_terms: [],
    parent_id: null,
    via: null,
    added_at: now - DAY,
    ends_at: new Date(2026, 11, 29, 12, 0).getTime(),
    ended_at: null,
    unreachable: null,
    ref: {},
    ...patch,
  };
}

describe("followEndLabel", () => {
  it("names the end date, tomorrow, today, no end and ended", () => {
    expect(followEndLabel(follow(), now)).toBe("until 29 Dec");
    expect(followEndLabel(follow({ ends_at: now + DAY }), now)).toBe(
      "ends tomorrow",
    );
    expect(followEndLabel(follow({ ends_at: now + 3_600_000 }), now)).toBe(
      "ends today",
    );
    expect(followEndLabel(follow({ ends_at: null }), now)).toBe("no end");
    expect(
      followEndLabel(
        follow({ ended_at: new Date(2026, 11, 3).getTime() }),
        now,
      ),
    ).toBe("ended 3 Dec");
  });

  it("adds the year only when it isn't this one", () => {
    expect(followDate(new Date(2027, 0, 5).getTime(), now)).toBe("5 Jan 2027");
  });
});

describe("isFollowEndingSoon", () => {
  it("is true up to the end of tomorrow, never for ended or endless", () => {
    expect(isFollowEndingSoon(follow({ ends_at: now + DAY }), now)).toBe(true);
    expect(isFollowEndingSoon(follow({ ends_at: now + 2 * DAY }), now)).toBe(
      false,
    );
    expect(isFollowEndingSoon(follow({ ends_at: null }), now)).toBe(false);
    expect(
      isFollowEndingSoon(follow({ ends_at: now + DAY, ended_at: now }), now),
    ).toBe(false);
  });
});

describe("followGroups", () => {
  const pr = follow({
    id: "pr",
    feature_terms: ["checkout", "one-tap pay"],
    added_at: now - 2 * DAY,
  });
  const issue = follow({
    id: "issue",
    kind: "linear_issue",
    title: "Checkout redesign",
    parent_id: "pr",
    via: "via #12",
    added_at: now - DAY,
  });
  const project = follow({
    id: "project",
    kind: "linear_project",
    title: "Checkout",
    parent_id: "pr",
    via: "via #12",
    added_at: now - 2 * DAY,
  });
  const thread = follow({
    id: "thread",
    kind: "slack_thread",
    title: "Feedback on checkout",
    reason: "Added by you",
    added_at: now,
    ends_at: null,
  });
  const ended = follow({
    id: "old",
    kind: "slack_channel",
    title: "#beta",
    ended_at: now - 3 * DAY,
  });

  it("puts newest first, derived items under their parent, ended apart", () => {
    const { active, ended: gone } = followGroups(
      [issue, pr, ended, project, thread],
      now,
    );
    expect(active.map((r) => [r.follow.id, r.depth])).toEqual([
      ["thread", 0],
      ["pr", 0],
      ["project", 1],
      ["issue", 1],
    ]);
    expect(gone.map((r) => r.follow.id)).toEqual(["old"]);
  });

  it("writes reason, terms and the end, and via for a derived item", () => {
    const { active } = followGroups([pr, issue], now);
    expect(active[0].subtitle).toBe(
      "feedback on the new checkout flow · checkout, one-tap pay · until 29 Dec",
    );
    expect(active[1].subtitle).toBe(
      "via #12 · feedback on the new checkout flow · until 29 Dec",
    );
  });

  it("moves a follow past its end to Ended before the computer marks it", () => {
    const { active, ended: gone } = followGroups(
      [follow({ ends_at: now - 1 })],
      now,
    );
    expect(active).toEqual([]);
    expect(gone).toHaveLength(1);
  });

  it("keeps a derived item whose parent is gone at the top level", () => {
    const { active } = followGroups([issue], now);
    expect(active.map((r) => r.depth)).toEqual([0]);
  });
});

describe("extendedEnd", () => {
  it("counts from the current end, or from now once it has passed", () => {
    const f = follow({ ends_at: now + DAY });
    expect(extendedEnd(f, "1w", now)).toBe(now + 8 * DAY);
    expect(extendedEnd(f, "2w", now)).toBe(now + 15 * DAY);
    expect(extendedEnd(f, "none", now)).toBeNull();
    expect(
      extendedEnd(
        follow({ ended_at: now - DAY, ends_at: now - DAY }),
        "1w",
        now,
      ),
    ).toBe(now + 7 * DAY);
    expect(extendedEnd(follow({ ends_at: now }), "1m", now - DAY)).toBe(
      new Date(2027, 0, 15, 12, 0).getTime(),
    );
  });
});

describe("followingEmptyMessage", () => {
  it("names the teammate on a duty", () => {
    expect(followingEmptyMessage("feedback")).toBe(
      "Send @feedback a Slack thread, a channel or a pull request to follow.",
    );
    expect(followingEmptyMessage(null)).toBe(
      "Add a Slack thread, a channel, a pull request, or a Linear issue or project to follow.",
    );
  });
});
