import type { PullRequestDetail } from "../codeHost/prTypes";
import { beforeEach, describe, expect, it, vi } from "vitest";

const responses = new Map<string, unknown>();

vi.mock("./glab", () => ({
  glabGraphql: vi.fn(async (_host: string, query: string) => {
    for (const [field, data] of responses) {
      if (query.includes(field)) {
        if (data instanceof Error) {
          throw data;
        }

        return data;
      }
    }
    throw new Error("unknown field");
  }),
}));

const { fetchMrExtras } = await import("./mrExtras");
const ref = { kind: "gitlab" as const, host: "gitlab.com", path: "g/p" };

function detail(overrides: Partial<PullRequestDetail> = {}): PullRequestDetail {
  return {
    number: 4,
    headRefName: "feat",
    baseRefName: "main",
    repoNameWithOwner: "g/p",
    comments: [],
    reviewers: [],
    reviewDecision: null,
    ...overrides,
  } as PullRequestDetail;
}

function mr(fields: Record<string, unknown>): unknown {
  return { project: { mergeRequest: fields } };
}

describe("fetchMrExtras", () => {
  beforeEach(() => {
    responses.clear();
  });

  it("shows reviewers' verdicts and lets changes requested decide", async () => {
    responses.set(
      "reviewState",
      mr({
        reviewers: {
          nodes: [
            {
              username: "bo",
              mergeRequestInteraction: { reviewState: "REQUESTED_CHANGES" },
            },
            {
              username: "cy",
              mergeRequestInteraction: { reviewState: "REVIEWED" },
            },
            {
              username: "di",
              mergeRequestInteraction: { reviewState: "UNREVIEWED" },
            },
          ],
        },
      }),
    );
    const { detail: out } = await fetchMrExtras(
      ref,
      detail({
        reviewers: [
          { login: "ana", avatarUrl: null, state: "APPROVED" },
          { login: "bo", avatarUrl: null, state: "REQUESTED" },
          { login: "cy", avatarUrl: null, state: "REQUESTED" },
          { login: "di", avatarUrl: null, state: "REQUESTED" },
        ],
      }),
      null,
    );
    expect(out.reviewers?.map((r) => [r.login, r.state])).toEqual([
      ["ana", "APPROVED"],
      ["bo", "CHANGES_REQUESTED"],
      ["cy", "COMMENTED"],
      ["di", "REQUESTED"],
    ]);
    expect(out.reviewDecision).toBe("CHANGES_REQUESTED");
  });

  it("keeps reviewers as requested on a GitLab without review states", async () => {
    responses.set(
      "reviewState",
      new Error("Field 'reviewState' doesn't exist"),
    );
    const reviewers = [
      { login: "bo", avatarUrl: null, state: "REQUESTED" as const },
    ];
    const { detail: out } = await fetchMrExtras(
      ref,
      detail({ reviewers }),
      null,
    );
    expect(out.reviewers).toEqual(reviewers);
    expect(out.reviewDecision).toBeNull();
  });
  it("says who last edited the description and each note", async () => {
    responses.set(
      "lastEditedBy",
      mr({
        lastEditedAt: "2026-02-01T00:00:00Z",
        lastEditedBy: { username: "ana" },
        notes: {
          nodes: [
            { id: "n1", lastEditedAt: null, lastEditedBy: { username: "x" } },
            {
              id: "n2",
              lastEditedAt: "2026-02-02T00:00:00Z",
              lastEditedBy: { username: "bo" },
            },
          ],
        },
      }),
    );
    const comment = { id: "", lastEditedAt: null, lastEditedBy: null };
    const { detail: out } = await fetchMrExtras(
      ref,
      detail({
        comments: [
          { ...comment, id: "n1" },
          { ...comment, id: "n2" },
        ] as PullRequestDetail["comments"],
      }),
      null,
    );
    expect(out).toMatchObject({
      lastEditedAt: "2026-02-01T00:00:00Z",
      lastEditedBy: "ana",
    });
    expect(
      out.comments?.map((c) => [c.id, c.lastEditedBy, c.lastEditedAt]),
    ).toEqual([
      ["n1", null, null],
      ["n2", "bo", "2026-02-02T00:00:00Z"],
    ]);
  });

  it("leaves edits out when GitLab won't say", async () => {
    responses.set(
      "lastEditedBy",
      new Error("Field 'lastEditedBy' doesn't exist"),
    );
    const { detail: out } = await fetchMrExtras(ref, detail(), null);
    expect(out).not.toHaveProperty("lastEditedBy");
  });
  it("turns award emoji on the MR and its notes into reactions", async () => {
    const award = (name: string, username: string) => ({
      name,
      user: { username },
    });
    responses.set(
      "awardEmoji",
      mr({
        awardEmoji: {
          nodes: [
            award("thumbsup", "me"),
            award("thumbsup", "ana"),
            award("cactus", "ana"),
          ],
        },
        notes: {
          nodes: [
            {
              id: "gid://gitlab/DiffNote/7",
              awardEmoji: { nodes: [award("rocket", "ana")] },
            },
          ],
        },
      }),
    );
    const { detail: out } = await fetchMrExtras(
      ref,
      detail({
        comments: [
          { id: "gid://gitlab/DiffNote/7" },
          { id: "gid://gitlab/Note/8" },
        ] as PullRequestDetail["comments"],
      }),
      "me",
    );
    expect(out.reactions).toEqual([
      { content: "THUMBS_UP", count: 2, viewerHasReacted: true },
    ]);
    expect(out.comments?.map((c) => c.reactions)).toEqual([
      [{ content: "ROCKET", count: 1, viewerHasReacted: false }],
      [],
    ]);
  });

  it("links the open MRs under and on top of this one", async () => {
    const node = (iid: string, draft = false) => ({
      iid,
      title: `MR ${iid}`,
      webUrl: `https://gitlab.com/g/p/-/merge_requests/${iid}`,
      state: "opened",
      draft,
    });
    responses.set("sourceBranches", {
      project: { on: { nodes: [node("2")] }, by: { nodes: [node("9", true)] } },
    });
    const { detail: out } = await fetchMrExtras(ref, detail(), null);
    expect(out.stackedOn).toEqual([
      {
        number: 2,
        title: "MR 2",
        state: "OPEN",
        isDraft: false,
        url: "https://gitlab.com/g/p/-/merge_requests/2",
        repo: "g/p",
      },
    ]);
    expect(out.stackedBy?.map((l) => [l.number, l.isDraft])).toEqual([
      [9, true],
    ]);
  });
});
