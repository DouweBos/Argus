/**
 * The writes and side reads of one pull request's screen: lifecycle, reactions,
 * the visit mark, its diff and Viewed marks, and its review guide. Each write
 * reloads the detail; the host captures `pull_request_detail_acted` for the
 * ones it does, so only close is counted here.
 */

import type {
  RemotePullRequestDetail,
  RemotePullRequestReviewComment,
  RemoteReviewGuideState,
  RemoteViewedFile,
} from "@argus/remote-protocol";
import {
  describeError,
  explainPullRequestError,
  NOT_CONNECTED_MESSAGE,
  type ReactionContent,
} from "@argus/client-core";
import { RemoteError, type Transport } from "@argus/remote-client";
import { request } from "../lib/request";
import { capture } from "../telemetry/telemetry";
import { currentTransport } from "./connection";
import { useProjectsStore } from "./projects";
import { usePullRequestsStore } from "./pullRequests";

function transport(): Transport {
  const t = currentTransport();
  if (!t) {
    throw new RemoteError("offline", NOT_CONNECTED_MESSAGE);
  }

  return t;
}

function fail(err: unknown): never {
  throw new Error(explainPullRequestError(describeError(err)));
}

function reload(repo: string, number: number): void {
  void usePullRequestsStore
    .getState()
    .loadDetail(repo, number, { background: true });
}

type Lifecycle =
  | "github.close_pull_request"
  | "github.delete_pull_request_branch"
  | "github.ready_pull_request"
  | "github.reopen_pull_request";

async function lifecycle(
  method: Lifecycle,
  repo: string,
  number: number,
): Promise<void> {
  try {
    await request(transport(), method, { repo, number });
  } catch (err) {
    fail(err);
  } finally {
    reload(repo, number);
  }
}

export async function closePullRequest(repo: string, number: number) {
  await lifecycle("github.close_pull_request", repo, number);
  capture("web_pull_request_acted", { action: "close" });
  void usePullRequestsStore.getState().refresh({ background: true });
}

export const reopenPullRequest = (repo: string, number: number) =>
  lifecycle("github.reopen_pull_request", repo, number);

export const markPullRequestReady = (repo: string, number: number) =>
  lifecycle("github.ready_pull_request", repo, number);

export const deletePullRequestBranch = (repo: string, number: number) =>
  lifecycle("github.delete_pull_request_branch", repo, number);

/** `subjectId` is the PR's `node_id` or a comment's `id`; `reacted` takes it away. */
export async function togglePullRequestReaction(
  repo: string,
  number: number,
  subjectId: string,
  content: ReactionContent,
  reacted: boolean,
): Promise<void> {
  try {
    await request(transport(), "github.toggle_pull_request_reaction", {
      repo,
      number,
      subject_id: subjectId,
      content,
      reacted,
    });
  } catch (err) {
    fail(err);
  } finally {
    reload(repo, number);
  }
}

/** The new session's id, on the head branch with an agent merging the base in. */
export async function resolvePullRequestConflicts(
  repo: string,
  number: number,
): Promise<string> {
  try {
    const { session_id } = await request(
      transport(),
      "github.resolve_pull_request_conflicts",
      { repo, number },
    );

    return session_id;
  } catch (err) {
    fail(err);
  }
}

/** Records this look, so the next one's `last_visited_at` marks what's new. */
export function markPullRequestVisited(repo: string, number: number): void {
  const t = currentTransport();
  if (t) {
    void request(t, "github.mark_pull_request_visited", { repo, number }).catch(
      () => {},
    );
  }
}

export async function pullRequestDiff(
  repo: string,
  number: number,
): Promise<string> {
  try {
    const { diff } = await request(transport(), "github.pull_request_diff", {
      repo,
      number,
    });

    return diff;
  } catch (err) {
    fail(err);
  }
}

export async function pullRequestViewedFiles(
  repo: string,
  number: number,
): Promise<RemoteViewedFile[]> {
  const { files } = await request(
    transport(),
    "github.pull_request_viewed_files",
    { repo, number },
  );

  return files;
}

export async function setPullRequestFileViewed(
  repo: string,
  number: number,
  path: string,
  viewed: boolean,
): Promise<RemoteViewedFile[]> {
  try {
    const { files } = await request(
      transport(),
      "github.set_pull_request_file_viewed",
      { repo, number, path, viewed },
    );

    return files;
  } catch (err) {
    fail(err);
  }
}

export async function pullRequestGuide(
  repo: string,
  number: number,
  headSha: string | null,
): Promise<RemoteReviewGuideState> {
  const { guide } = await request(transport(), "review_guides.get", {
    repo,
    number,
    ...(headSha ? { head_sha: headSha } : {}),
  });

  return guide;
}

export async function generatePullRequestGuide(
  repo: string,
  number: number,
  headSha: string | null,
  force: boolean,
): Promise<RemoteReviewGuideState> {
  try {
    const { guide } = await request(transport(), "review_guides.generate", {
      repo,
      number,
      force,
      ...(headSha ? { head_sha: headSha } : {}),
    });

    return guide;
  } catch (err) {
    fail(err);
  }
}

/** A read-only agent's answer to a question about one stop of the guide. */
export async function askAboutGuideStop(
  repo: string,
  number: number,
  headSha: string | null,
  stopId: string,
  question: string,
): Promise<string> {
  try {
    const { answer } = await request(transport(), "review_guides.ask", {
      repo,
      number,
      stop_id: stopId,
      question,
      ...(headSha ? { head_sha: headSha } : {}),
    });

    return answer;
  } catch (err) {
    fail(err);
  }
}

/** The drafted line comments and a verdict, posted as one review. */
export async function postPullRequestReview(
  repo: string,
  number: number,
  event: "APPROVE" | "COMMENT" | "REQUEST_CHANGES",
  body: string,
  comments: RemotePullRequestReviewComment[],
): Promise<void> {
  try {
    const { accepted } = await request(
      transport(),
      "github.review_pull_request",
      { repo, number, event, body, comments },
    );
    if (!accepted) {
      throw new Error("GitHub didn't take the review.");
    }
  } catch (err) {
    fail(err);
  }
  reload(repo, number);
}

/** The head branch's session, made when there's none; null without a project. */
export async function sessionOnHead(
  detail: RemotePullRequestDetail,
): Promise<string | null> {
  const root = detail.repo_root;
  if (!root) {
    return null;
  }
  const projects = useProjectsStore.getState();
  const existing = projects.sessionsByRepo[root]?.find(
    (s) => s.kind !== "project_root" && s.branch === detail.head_ref,
  );
  if (existing) {
    return existing.id;
  }
  try {
    const session = await projects.createSession({
      repoRoot: root,
      branch: detail.head_ref,
      description: `PR #${detail.number}: ${detail.title}\n\n${detail.url}`,
      useExistingBranch: true,
      baseBranch: detail.base_ref,
    });
    await projects.loadSessions(root).catch(() => {});

    return session.id;
  } catch (err) {
    throw new Error(describeError(err));
  }
}

/** Replaces the description; the failure is worded for the editor, which stays open. */
export async function editPullRequestBody(
  repo: string,
  number: number,
  body: string,
): Promise<void> {
  try {
    const { accepted } = await request(
      transport(),
      "github.edit_pull_request_body",
      { repo, number, body },
    );
    if (!accepted) {
      throw new Error("the host didn't take it");
    }
  } catch (err) {
    throw new Error(
      `Couldn't save the description — ${explainPullRequestError(describeError(err))}`,
    );
  }
  reload(repo, number);
}
