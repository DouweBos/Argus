import type {
  RemotePullRequestCheck,
  RemotePullRequestComment,
  RemotePullRequestCommit,
} from "@argus/remote-protocol";
import { describe, expect, it } from "vitest";
import {
  checksCell,
  pullRequestActivity,
  pullRequestTimeline,
  pullRequestVerdict,
  quoteReply,
  sizeBarSegments,
  toggledReactions,
  type VerdictInput,
  offersEdit,
  offersBypass,
} from "./prOverview";

// Vectors shared with ArgusCore's `PullRequestOverviewTests`.
function pr(over: Partial<VerdictInput> = {}): VerdictInput {
  return {
    base_ref: "main",
    checks: [],
    head_ref_exists: true,
    is_draft: false,
    mergeable: "MERGEABLE",
    merged: false,
    review_decision: null,
    state: "OPEN",
    ...over,
  };
}

function check(
  name: string,
  status: string,
  conclusion: string | null = null,
  required = false,
): RemotePullRequestCheck {
  return { name, status, conclusion, required, details_url: null };
}

const at = (minutes: number) =>
  new Date((1_800_000_000 + minutes * 60) * 1000).toISOString();

function comment(
  id: string,
  minutes: number,
  by = "maya",
): RemotePullRequestComment {
  return {
    id,
    author: by,
    body: id,
    created_at: at(minutes),
    kind: "issue",
    review_state: null,
    author_avatar_url: null,
    url: null,
    body_blocks: [],
    reactions: [],
    is_author: false,
    last_edited_by: null,
    inline_comments: [],
  };
}

function commit(oid: string, minutes: number): RemotePullRequestCommit {
  return {
    oid,
    short_oid: oid,
    subject: oid,
    author: null,
    author_avatar_url: null,
    date: at(minutes),
    url: "",
  };
}

const timelinePr = (
  comments: RemotePullRequestComment[],
  commits: RemotePullRequestCommit[],
) => ({ comments, commits, viewer_login: "douwe" });

describe("pullRequestVerdict", () => {
  it("conflictsWinAndReasonListsTheRest", () => {
    const verdict = pullRequestVerdict(
      pr({
        mergeable: "CONFLICTING",
        is_draft: true,
        checks: [
          check("a", "completed", "failure"),
          check("b", "completed", "failure"),
          check("c", "completed", "success"),
        ],
      }),
    );
    expect(verdict.kind).toBe("conflicts");
    expect(verdict.headline).toBe("Merge conflicts");
    expect(verdict.reason).toBe("Also: 2 checks failing, draft");
    expect(verdict.action).toBe("resolve_in_session");
  });

  it("offers ready for review on a draft that is otherwise green", () => {
    const verdict = pullRequestVerdict(
      pr({ is_draft: true, checks: [check("a", "completed", "success")] }),
    );
    expect(verdict.kind).toBe("draft");
    expect(verdict.action).toBe("ready_for_review");
    expect(verdict.reason).toBe("Mark it ready for review when it's done.");
  });

  it("is ready to merge when green", () => {
    const verdict = pullRequestVerdict(
      pr({
        review_decision: "APPROVED",
        checks: [check("a", "completed", "success")],
      }),
    );
    expect(verdict.kind).toBe("ready");
    expect(verdict.action).toBe("merge");
  });

  it("offers delete branch on a merged one only while the branch exists", () => {
    expect(
      pullRequestVerdict(pr({ state: "MERGED", merged: true })).action,
    ).toBe("delete_branch");
    expect(
      pullRequestVerdict(
        pr({ state: "MERGED", merged: true, head_ref_exists: false }),
      ).action,
    ).toBeNull();
    expect(
      pullRequestVerdict(pr({ state: "MERGED", merged: true })).headline,
    ).toBe("Merged into main");
  });

  it("offers reopen on a closed one", () => {
    const verdict = pullRequestVerdict(pr({ state: "CLOSED" }));
    expect(verdict.headline).toBe("Closed without merge");
    expect(verdict.action).toBe("reopen");
  });

  it("counts only required checks as pending when some are", () => {
    const checks = [
      check("a", "in_progress", null, true),
      check("b", "queued", null, true),
      check("c", "in_progress"),
      check("d", "in_progress", null, true),
    ];
    expect(pullRequestVerdict(pr({ checks })).headline).toBe(
      "3 required pending",
    );
    expect(
      pullRequestVerdict(pr({ checks: [check("c", "in_progress")] })).headline,
    ).toBe("1 check pending");
    expect(checksCell(checks).label).toBe("3 required pending");
  });
});

describe("pullRequestTimeline", () => {
  it("commitsAreRowsAtTheirTime", () => {
    const entries = pullRequestTimeline(
      timelinePr(
        [comment("c1", 0), comment("c2", 30)],
        [commit("k1", 10), commit("k2", 20), commit("k3", 40)],
      ),
      "all",
      null,
    );
    expect(entries.map((e) => e.id)).toEqual(["c:c1", "k:k1", "c:c2", "k:k3"]);
    const run = entries[1];
    expect(run.kind === "commits" && run.commits.map((c) => c.oid)).toEqual([
      "k1",
      "k2",
    ]);
  });

  it("puts the New divider above the first newer entry", () => {
    const entries = pullRequestTimeline(
      timelinePr(
        [comment("c1", 0), comment("c2", 30)],
        [commit("k1", 10), commit("k2", 20)],
      ),
      "all",
      at(15),
    );
    expect(entries.map((e) => e.id)).toEqual([
      "c:c1",
      "k:k1",
      "new",
      "k:k2",
      "c:c2",
    ]);
  });

  it("keeps commits only under All", () => {
    const entries = pullRequestTimeline(
      timelinePr(
        [comment("c1", 0, "douwe"), comment("c2", 5)],
        [commit("k1", 1)],
      ),
      "mine",
      null,
    );
    expect(entries.map((e) => e.id)).toEqual(["c:c1"]);
  });

  it("says what is new in Activity", () => {
    const overview = timelinePr(
      [comment("c1", 0), comment("c2", 30), comment("c3", 31, "douwe")],
      [commit("k1", 40)],
    );
    expect(pullRequestActivity(overview, at(10))).toBe(
      "1 new comment · 1 new commit",
    );
    expect(pullRequestActivity(overview, at(50))).toBe("No new activity");
    expect(pullRequestActivity(overview, null)).toBe("First visit");
  });
});

describe("reactions and composer", () => {
  it("reactionsToggleTheViewersOwn", () => {
    const start = [
      { content: "ROCKET" as const, count: 1, viewer_has_reacted: true },
    ];
    expect(toggledReactions(start, "ROCKET")).toEqual([]);
    expect(toggledReactions(start, "THUMBS_UP").map((r) => r.content)).toEqual([
      "THUMBS_UP",
      "ROCKET",
    ]);
  });

  it("quotes a body under the draft", () => {
    expect(quoteReply("", "a\nb")).toBe("> a\n> b\n\n");
    expect(quoteReply("hi", "a")).toBe("hi\n\n> a\n\n");
  });

  it("splits the size bar as GitHub does", () => {
    expect(sizeBarSegments(0, 0)).toEqual({ added: 0, removed: 0 });
    expect(sizeBarSegments(3567, 208)).toEqual({ added: 5, removed: 0 });
    expect(sizeBarSegments(30, 30)).toEqual({ added: 2, removed: 1 });
  });
});

describe("description edit", () => {
  it("editNeedsPermission", () => {
    expect(offersEdit({ viewer_can_edit: true }, true)).toBe(true);
    expect(offersEdit({ viewer_can_edit: false }, true)).toBe(false);
    expect(offersEdit({ viewer_can_edit: true }, false)).toBe(false);
  });

  it("bypassOfferedOnlyWhenBlockedAndAllowed", () => {
    const failing = [check("ci", "completed", "failure", true)];
    const pending = [check("ci", "in_progress", null, true)];
    const can = (over: Partial<VerdictInput>, allowed = true, control = true) =>
      offersBypass({ ...pr(over), viewer_can_bypass: allowed }, control);

    expect(can({ checks: failing })).toBe(true);
    expect(can({ checks: pending })).toBe(true);
    expect(can({ review_decision: "REVIEW_REQUIRED" })).toBe(true);
    expect(can({ review_decision: "CHANGES_REQUESTED" })).toBe(true);

    expect(can({ checks: failing }, false)).toBe(false);
    expect(can({ checks: failing }, true, false)).toBe(false);
    expect(can({ checks: failing, mergeable: "CONFLICTING" })).toBe(false);
    expect(can({ checks: failing, is_draft: true })).toBe(false);
    expect(can({})).toBe(false);
    expect(can({ merged: true, state: "MERGED" })).toBe(false);
    expect(can({ state: "CLOSED", checks: failing })).toBe(false);
  });
});
