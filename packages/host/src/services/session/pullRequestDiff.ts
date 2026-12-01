/**
 * A session's pull request as pushed: the pull request's own base branch to
 * the head commit reviewers and CI see, whatever the worktree has done since,
 * so it matches the code host's Files tab. The head is the code host's when
 * known, else the remote-tracking branch.
 */

import { appState } from "../../state";
import {
  sessionPullRequest,
  sessionPullRequestBase,
  sessionPullRequestHeadSha,
} from "../github/sessionPullRequests";
import { git } from "./git";
import { sessionMergeBase } from "./sessionOps";

export interface PullRequestRange {
  from: string;
  to: string;
  /** The worktree no longer matches the push: new commits or uncommitted work. */
  moved: boolean;
}

async function commit(cwd: string, ref: string): Promise<string | null> {
  try {
    return (
      (
        await git(cwd, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`])
      ).trim() || null
    );
  } catch {
    return null;
  }
}

async function fetchBranch(cwd: string, branch: string): Promise<void> {
  try {
    await git(cwd, ["fetch", "--quiet", "origin", branch]);
  } catch {
    // Offline or no such remote branch: use what's already here.
  }
}

/** Where `head` left the pull request's base branch on origin; null when that branch isn't reachable. */
async function pullRequestMergeBase(
  cwd: string,
  base: string,
  head: string,
): Promise<string | null> {
  const ref = `refs/remotes/origin/${base}`;
  if (!(await commit(cwd, ref))) {
    await fetchBranch(cwd, base);
  }
  if (!(await commit(cwd, ref))) {
    return null;
  }
  try {
    return (await git(cwd, ["merge-base", ref, head])).trim() || null;
  } catch {
    return null;
  }
}

export async function pullRequestDiffRange(
  sessionId: string,
): Promise<PullRequestRange> {
  const session = appState.sessions.get(sessionId);
  if (!session || !sessionPullRequest(sessionId)) {
    throw "This session has no pull request";
  }
  const cwd = session.path;
  const known = sessionPullRequestHeadSha(sessionId);
  let head = known ? await commit(cwd, known) : null;
  if (!head && session.branch) {
    // Pushed from somewhere else (CI, another machine): not here until fetched.
    await fetchBranch(cwd, session.branch);
    head =
      (known ? await commit(cwd, known) : null) ??
      (await commit(cwd, `refs/remotes/origin/${session.branch}`));
  }
  if (!head) {
    throw "The pull request's head commit isn't on this computer";
  }
  // The session's own base can be the PR's head (a review session forked from it) or a stack's parent.
  const base = sessionPullRequestBase(sessionId);
  const from =
    (base ? await pullRequestMergeBase(cwd, base, head) : null) ??
    (await sessionMergeBase(sessionId, head));
  if (!from) {
    throw "This session has no base branch to compare with";
  }
  const local = await commit(cwd, "HEAD");
  const dirty = (await git(cwd, ["status", "--porcelain"])).trim() !== "";

  return { from, to: head, moved: local !== head || dirty };
}
