/**
 * A session's pull request as pushed: its base to the head commit reviewers
 * and CI see, whatever the worktree has done since. The head is the code
 * host's when known, else the remote-tracking branch.
 */

import { appState } from "../../state";
import {
  sessionPullRequest,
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
    try {
      await git(cwd, ["fetch", "--quiet", "origin", session.branch]);
    } catch {
      // Offline or no such remote branch: try what's already here.
    }
    head =
      (known ? await commit(cwd, known) : null) ??
      (await commit(cwd, `refs/remotes/origin/${session.branch}`));
  }
  if (!head) {
    throw "The pull request's head commit isn't on this computer";
  }
  const from = await sessionMergeBase(sessionId, head);
  if (!from) {
    throw "This session has no base branch to compare with";
  }
  const local = await commit(cwd, "HEAD");
  const dirty = (await git(cwd, ["status", "--porcelain"])).trim() !== "";

  return { from, to: head, moved: local !== head || dirty };
}
