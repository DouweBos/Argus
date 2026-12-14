// @vitest-environment jsdom
import type { RemotePullRequestDetail } from "@argus/remote-protocol";
import type { Transport } from "@argus/remote-client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useConnectionStore } from "./connection";
import { resetHostStores } from "./hostSync";
import { useProjectsStore } from "./projects";
import {
  askAboutGuideStop,
  closePullRequest,
  deletePullRequestBranch,
  editPullRequestBody,
  generatePullRequestGuide,
  markPullRequestReady,
  postPullRequestReview,
  reopenPullRequest,
  resolvePullRequestConflicts,
  sessionOnHead,
  setPullRequestFileViewed,
  togglePullRequestReaction,
} from "./pullRequestDetail";

function fakeTransport(handlers: Record<string, (p: unknown) => unknown>) {
  const request = vi.fn(async (method: string, params: unknown) => {
    const handler = handlers[method];
    if (!handler) {
      throw new Error(`no ${method}`);
    }

    return handler(params);
  });
  useConnectionStore.setState({
    transport: { request } as unknown as Transport,
    connection: "ready",
  });

  return request;
}

const accepted = () => ({ accepted: true });
// Each write reloads the detail; that read isn't what these check.
const reload = { "github.pull_request": () => new Promise(() => {}) };

function calls(request: ReturnType<typeof fakeTransport>, method: string) {
  return request.mock.calls
    .filter(([m]) => m === method)
    .map(([, params]) => params);
}

const detail = {
  number: 7,
  title: "Fix login",
  url: "https://github.com/me/app/pull/7",
  head_ref: "fix-login",
  base_ref: "main",
  repo_root: "/code/app",
} as RemotePullRequestDetail;

beforeEach(() => resetHostStores());

describe("pull request detail writes", () => {
  it("sends each lifecycle write for the pull request", async () => {
    const request = fakeTransport({
      ...reload,
      "github.close_pull_request": accepted,
      "github.reopen_pull_request": accepted,
      "github.ready_pull_request": accepted,
      "github.delete_pull_request_branch": accepted,
    });
    await closePullRequest("me/app", 7);
    await reopenPullRequest("me/app", 7);
    await markPullRequestReady("me/app", 7);
    await deletePullRequestBranch("me/app", 7);
    for (const method of [
      "github.close_pull_request",
      "github.reopen_pull_request",
      "github.ready_pull_request",
      "github.delete_pull_request_branch",
    ]) {
      expect(calls(request, method)).toEqual([{ repo: "me/app", number: 7 }]);
    }
  });

  it("toggles a reaction on its subject and resolves into a session", async () => {
    const request = fakeTransport({
      ...reload,
      "github.toggle_pull_request_reaction": accepted,
      "github.resolve_pull_request_conflicts": () => ({ session_id: "s1" }),
    });
    await togglePullRequestReaction("me/app", 7, "c1", "HEART", true);
    expect(calls(request, "github.toggle_pull_request_reaction")).toEqual([
      {
        repo: "me/app",
        number: 7,
        subject_id: "c1",
        content: "HEART",
        reacted: true,
      },
    ]);
    expect(await resolvePullRequestConflicts("me/app", 7)).toBe("s1");
  });

  it("asksAboutAStopAtTheHead", async () => {
    const request = fakeTransport({
      "github.set_pull_request_file_viewed": () => ({ files: [] }),
      "review_guides.generate": () => ({ guide: { status: "generating" } }),
      "review_guides.ask": () => ({ answer: "Because the TV app shares it." }),
    });
    await setPullRequestFileViewed("me/app", 7, "src/a.ts", true);
    await generatePullRequestGuide("me/app", 7, "abc", true);
    const answer = await askAboutGuideStop("me/app", 7, "abc", "s2", "Why?");
    expect(answer).toBe("Because the TV app shares it.");
    expect(calls(request, "github.set_pull_request_file_viewed")).toEqual([
      { repo: "me/app", number: 7, path: "src/a.ts", viewed: true },
    ]);
    expect(calls(request, "review_guides.generate")).toEqual([
      { repo: "me/app", number: 7, force: true, head_sha: "abc" },
    ]);
    expect(calls(request, "review_guides.ask")).toEqual([
      { repo: "me/app", number: 7, stop_id: "s2", question: "Why?", head_sha: "abc" },
    ]);
  });

  it("postsTheReviewWithItsLineComments", async () => {
    const comment = { path: "a.ts", side: "RIGHT" as const, line: 3, body: "Nit" };
    let ok = true;
    const request = fakeTransport({
      ...reload,
      "github.review_pull_request": () => ({ accepted: ok }),
    });
    await postPullRequestReview("me/app", 7, "REQUEST_CHANGES", "", [comment]);
    expect(calls(request, "github.review_pull_request")).toEqual([
      {
        repo: "me/app",
        number: 7,
        event: "REQUEST_CHANGES",
        body: "",
        comments: [comment],
      },
    ]);
    ok = false;
    await expect(
      postPullRequestReview("me/app", 7, "APPROVE", "", []),
    ).rejects.toThrow("didn't take");
  });
});

describe("editPullRequestBody", () => {
  it("savingSendsTheBody", async () => {
    const request = fakeTransport({
      ...reload,
      "github.edit_pull_request_body": accepted,
    });
    await editPullRequestBody("me/app", 7, "");
    expect(calls(request, "github.edit_pull_request_body")).toEqual([
      { repo: "me/app", number: 7, body: "" },
    ]);
  });

  it("aFailedSaveIsWordedForTheEditor", async () => {
    fakeTransport({
      "github.edit_pull_request_body": () => {
        throw new Error("HTTP 403: Must have admin rights");
      },
    });
    await expect(editPullRequestBody("me/app", 7, "x")).rejects.toThrow(
      /^Couldn't save the description — .*admin rights/,
    );
  });
});

describe("sessionOnHead", () => {
  it("checkOutReusesTheHeadBranchSession", async () => {
    const request = fakeTransport({});
    useProjectsStore.setState({
      sessionsByRepo: {
        "/code/app": [
          { id: "root", kind: "project_root", branch: "fix-login" },
          { id: "s9", kind: "worktree", branch: "fix-login" },
        ] as never,
      },
    });
    expect(await sessionOnHead(detail)).toBe("s9");
    expect(request).not.toHaveBeenCalled();
  });

  it("checkOutStartsOneOnTheExistingBranch", async () => {
    const request = fakeTransport({
      "sessions.create": () => ({ session: { id: "s10" } }),
      "sessions.list": () => ({ sessions: [] }),
    });
    expect(await sessionOnHead(detail)).toBe("s10");
    expect(calls(request, "sessions.create")).toEqual([
      {
        repo_root: "/code/app",
        branch: "fix-login",
        description: "PR #7: Fix login\n\nhttps://github.com/me/app/pull/7",
        use_existing_branch: true,
        base_branch: "main",
      },
    ]);
  });

  it("needs a project for the repo", async () => {
    fakeTransport({});
    expect(await sessionOnHead({ ...detail, repo_root: null })).toBeNull();
  });
});
