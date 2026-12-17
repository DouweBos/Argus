/**
 * Pull requests, narrowed for a phone.
 *
 * A paired desktop drives `gh` through the admin passthrough and gets the
 * whole `PullRequestDetail`, files and inline review threads included. A phone
 * wants to know whether CI is green, what was said, and whether it can hit
 * merge — so this maps the host records onto the small wire shapes in
 * `@argus/remote-protocol` and nothing more.
 *
 * Every method here is `denied` for a scoped grant (see `METHOD_SCOPE`): a
 * huddle guest reviews the agent it was handed, it does not speak on GitHub.
 */

import type {
  PullRequestDetail,
  PullRequestLink,
  PullRequestPerson,
  PullRequestReaction,
} from "../codeHost/prTypes";
import type { MergeStrategy } from "../github/prActions";
import type { PullRequestReview } from "../github/prReview";
import type { InterestingPullRequest } from "../github/pullRequests";
import type { ViewedFile } from "../github/viewedFiles";
import type {
  RemotePullRequest,
  RemotePullRequestDetail,
  RemotePullRequestLink,
  RemotePullRequestPerson,
  RemotePullRequestReaction,
} from "@argus/remote-protocol";
import { appState } from "../../state";
import {
  closePullRequest,
  commentOnPullRequest,
  reviewPullRequest,
  createPullRequest,
  getPullRequestDetail,
  getPullRequestDiff,
  getPullRequestViewedFiles,
  listInterestingPullRequests,
  mergePullRequest,
  setPullRequestFileViewed,
} from "../codeHost/pullRequests";
import { autofillPullRequest } from "../session/prAutofill";
import { readPullRequestTemplate } from "../session/pullRequest";
import { capture } from "../telemetry/telemetry";

function toRemotePullRequest(pr: InterestingPullRequest): RemotePullRequest {
  return {
    number: pr.number,
    title: pr.title,
    repo: pr.repoNameWithOwner,
    repo_root: pr.repoRoot,
    author: pr.author,
    is_draft: pr.isDraft,
    review_decision: pr.reviewDecision,
    head_ref: pr.headRefName,
    base_ref: pr.baseRefName,
    url: pr.url,
    updated_at: pr.updatedAt,
    reasons: pr.reasons,
  };
}

function person(p: PullRequestPerson): RemotePullRequestPerson {
  return { login: p.login, avatar_url: p.avatarUrl };
}

function reactions(list: PullRequestReaction[]): RemotePullRequestReaction[] {
  return list.map((r) => ({
    content: r.content,
    count: r.count,
    viewer_has_reacted: r.viewerHasReacted,
  }));
}

function prLink(l: PullRequestLink): RemotePullRequestLink {
  return {
    number: l.number,
    title: l.title,
    state: l.state,
    is_draft: l.isDraft,
    url: l.url,
    repo: l.repo,
  };
}

export function toRemotePullRequestDetail(
  pr: PullRequestDetail,
): RemotePullRequestDetail {
  return {
    number: pr.number,
    title: pr.title,
    repo: pr.repoNameWithOwner,
    url: pr.url,
    author: pr.author,
    body: pr.body,
    state: pr.state,
    is_draft: pr.isDraft,
    merged: pr.merged,
    mergeable: pr.mergeable,
    head_ref: pr.headRefName,
    base_ref: pr.baseRefName,
    head_sha: pr.commitList.at(-1)?.oid ?? null,
    additions: pr.additions,
    deletions: pr.deletions,
    changed_files: pr.changedFiles,
    checks: pr.checks.map((check) => ({
      name: check.name,
      status: check.status,
      conclusion: check.conclusion,
      required: check.isRequired,
      details_url: check.detailsUrl,
    })),
    comments: pr.comments.map((comment) => ({
      id: comment.id,
      author: comment.author,
      body: comment.body,
      created_at: comment.createdAt,
      kind: comment.kind,
      review_state: comment.reviewState ?? null,
      author_avatar_url: comment.authorAvatarUrl,
      url: comment.url,
      body_blocks: comment.bodyBlocks,
      reactions: reactions(comment.reactions),
      is_author: comment.isAuthor,
      last_edited_by: comment.lastEditedBy,
      inline_comments: (comment.inlineComments ?? []).map((inline) => ({
        id: inline.id,
        path: inline.path,
        line: inline.line,
        body: inline.body,
        url: inline.url,
        is_resolved: inline.isResolved,
      })),
    })),
    node_id: pr.nodeId || null,
    author_avatar_url: pr.authorAvatarUrl,
    created_at: pr.createdAt,
    body_blocks: pr.bodyBlocks,
    reactions: reactions(pr.reactions),
    last_edited_by: pr.lastEditedBy,
    last_edited_at: pr.lastEditedAt,
    viewer_login: pr.viewerLogin,
    viewer_can_edit: pr.viewerCanEdit,
    viewer_can_bypass: pr.viewerCanBypass,
    review_decision: pr.reviewDecision,
    reviewers: pr.reviewers.map((r) => ({ ...person(r), state: r.state })),
    assignees: pr.assignees.map(person),
    participants: pr.participants.map(person),
    labels: pr.labels,
    linked_issues: pr.linkedIssues.map((i) => ({
      source: i.source,
      identifier: i.identifier,
      title: i.title,
      url: i.url,
      argus_url: i.argusUrl,
    })),
    stacked_on: pr.stackedOn.map(prLink),
    stacked_by: pr.stackedBy.map(prLink),
    commits: [...pr.commitList]
      .sort((a, b) => (a.committedDate < b.committedDate ? -1 : 1))
      .map((c) => ({
        oid: c.oid,
        short_oid: c.abbreviatedOid,
        subject: c.message.split("\n")[0] ?? "",
        author: c.author,
        author_avatar_url: c.authorAvatarUrl,
        date: c.committedDate,
        url: c.url,
      })),
    unresolved_threads: pr.unresolvedThreads,
    head_ref_exists: pr.headRefExists,
    last_visited_at: pr.lastVisitedAt,
    repo_root: pr.repoRoot,
  };
}

/** `owner/repo` (or a GitLab `group/sub/project`) split at its last slash. */
function splitRepo(repo: string): { owner: string; name: string } {
  const cut = repo.lastIndexOf("/");
  const owner = repo.slice(0, cut);
  const name = repo.slice(cut + 1);
  if (cut <= 0 || !name) {
    throw `Not an owner/repo slug: ${repo}`;
  }

  return { owner, name };
}

export async function remotePullRequests(repoRoots: string[]): Promise<{
  pull_requests: RemotePullRequest[];
}> {
  const prs = await listInterestingPullRequests(repoRoots);

  return { pull_requests: prs.map(toRemotePullRequest) };
}

export async function remotePullRequest(
  repo: string,
  number: number,
): Promise<{ pull_request: RemotePullRequestDetail }> {
  const { owner, name } = splitRepo(repo);

  return {
    pull_request: toRemotePullRequestDetail(
      await getPullRequestDetail(owner, name, number),
    ),
  };
}

/**
 * Open a PR for a session's branch. The base and head come off the session
 * rather than the client — a phone knows which work it is looking at, not
 * which refs that means.
 */
export async function createRemotePullRequest(params: {
  body: string;
  draft: boolean;
  sessionId: string;
  title: string;
}): Promise<{ number: number; url: string }> {
  const session = appState.sessions.get(params.sessionId);
  if (!session) {
    throw `Session not found: ${params.sessionId}`;
  }
  if (!session.branch) {
    throw "This session has no branch to open a pull request for.";
  }
  if (!session.base_branch) {
    throw "This session has no base branch set.";
  }

  return await createPullRequest({
    repoRoot: session.repo_root,
    title: params.title,
    body: params.body,
    base: session.base_branch,
    head: session.branch,
    draft: params.draft,
  });
}

function sessionFor(sessionId: string) {
  const session = appState.sessions.get(sessionId);
  if (!session) {
    throw `Session not found: ${sessionId}`;
  }

  return session;
}

export function remotePullRequestTemplate(sessionId: string): {
  template: string | null;
} {
  return { template: readPullRequestTemplate(sessionFor(sessionId).repo_root) };
}

/** The same one-shot the desktop's "Fill in with Claude" runs. */
export async function fillRemotePullRequest(
  sessionId: string,
  title: string,
): Promise<{ body: string | null; title: string | null }> {
  const session = sessionFor(sessionId);
  const draft = await autofillPullRequest({
    sessionId,
    title,
    baseBranch: session.base_branch ?? "main",
  });

  return { body: draft?.body ?? null, title: draft?.title || null };
}

export async function mergeRemotePullRequest(
  repo: string,
  number: number,
  strategy: MergeStrategy,
  bypass?: boolean,
): Promise<{ accepted: boolean }> {
  const { owner, name } = splitRepo(repo);
  await mergePullRequest({ owner, repo: name, number, strategy, bypass });

  return { accepted: true };
}

export async function reviewRemotePullRequest(
  repo: string,
  number: number,
  review: PullRequestReview,
): Promise<void> {
  const { owner, name } = splitRepo(repo);
  await reviewPullRequest({ owner, repo: name, number, ...review });
}

export async function commentOnRemotePullRequest(
  repo: string,
  number: number,
  body: string,
): Promise<{ accepted: boolean }> {
  const { owner, name } = splitRepo(repo);
  await commentOnPullRequest({ owner, repo: name, number, body });

  return { accepted: true };
}

export async function remotePullRequestDiff(
  repo: string,
  number: number,
): Promise<{ diff: string }> {
  const { owner, name } = splitRepo(repo);

  return { diff: await getPullRequestDiff(owner, name, number) };
}

export async function remotePullRequestViewedFiles(
  repo: string,
  number: number,
): Promise<{ files: ViewedFile[] }> {
  const { owner, name } = splitRepo(repo);

  return { files: await getPullRequestViewedFiles(owner, name, number) };
}

export async function setRemotePullRequestFileViewed(params: {
  number: number;
  path: string;
  repo: string;
  viewed: boolean;
}): Promise<{ files: ViewedFile[] }> {
  const { owner, name } = splitRepo(params.repo);
  await setPullRequestFileViewed({ ...params, owner, repo: name });
  capture("diff_file_viewed", {
    source: "pull_request",
    viewed: params.viewed,
  });

  return remotePullRequestViewedFiles(params.repo, params.number);
}

export async function closeRemotePullRequest(
  repo: string,
  number: number,
): Promise<{ accepted: boolean }> {
  const { owner, name } = splitRepo(repo);
  await closePullRequest({ owner, repo: name, number });

  return { accepted: true };
}

/** `owner`, `repo` and `number` for the detail actions, from the wire's `owner/repo`. */
export function remoteTarget(
  repo: string,
  number: number,
): { number: number; owner: string; repo: string } {
  const { owner, name } = splitRepo(repo);

  return { owner, repo: name, number };
}
