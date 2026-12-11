/**
 * Where a started proposal's work lands.
 *
 * Work about an existing branch — a PR's head, usually — belongs on that
 * branch: in the session that already has it checked out, or in a new session
 * on it. Only work with no branch of its own gets a fresh one; stacking a new
 * branch on a PR never reaches the PR.
 */

import type { Proposal } from "./models";
import type { Session } from "../../session/models";
import { info } from "@argus/host/logger";
import { appState } from "../../../state";
import { pullRequestFromUrl } from "../../codeHost/remoteUrl";
import { getGithubSlugs } from "../../github/pullRequests";
import { githubGet } from "../../github/readOnly";
import { isBranchProtected } from "../../session/argusConfig";
import { readDefaultBranch } from "../../session/defaultBranch";
import { git } from "../../session/git";
import { GITHUB_PRS_SOURCE_ID } from "../../signals/sourceIds";

export type ProposalLanding =
  | { kind: "existing_branch"; branch: string }
  | { kind: "existing_session"; session: Session }
  | { kind: "new_branch" };

export async function resolveProposalLanding(
  proposal: Pick<Proposal, "cta" | "repo_root" | "source_ref">,
): Promise<ProposalLanding> {
  const repoRoot = proposal.repo_root;
  if (!repoRoot) {
    return { kind: "new_branch" };
  }
  const named = proposal.cta?.branch?.trim() || null;
  const branch = named ?? (await pullRequestHeadBranch(proposal, repoRoot));
  if (!branch || !(await isValidBranchName(repoRoot, branch))) {
    return { kind: "new_branch" };
  }
  // Never hand automation work straight to the default or a protected branch.
  if (
    branch === readDefaultBranch(repoRoot) ||
    isBranchProtected(repoRoot, branch)
  ) {
    return { kind: "new_branch" };
  }

  const session = sessionOnBranch(repoRoot, branch);
  if (session) {
    return { kind: "existing_session", session };
  }
  // A PR's head exists on GitHub by definition; a named branch is checked.
  if (!named || (await branchExists(repoRoot, branch))) {
    return { kind: "existing_branch", branch };
  }
  info(`Proposal branch "${branch}" does not exist; starting a new one`);

  return { kind: "new_branch" };
}

/** A worktree on the branch first, then the project root checked out on it. */
function sessionOnBranch(repoRoot: string, branch: string): Session | null {
  const matches = [...appState.sessions.values()].filter(
    (s) =>
      s.repo_root === repoRoot &&
      s.branch === branch &&
      (s.kind === "worktree" || s.kind === "project_root"),
  );

  return (
    matches.find((s) => s.kind === "worktree") ??
    matches.find((s) => s.kind === "project_root") ??
    null
  );
}

async function isValidBranchName(
  repoRoot: string,
  branch: string,
): Promise<boolean> {
  if (branch.startsWith("-")) {
    return false;
  }
  try {
    await git(repoRoot, ["check-ref-format", "--branch", branch]);

    return true;
  } catch {
    return false;
  }
}

async function branchExists(
  repoRoot: string,
  branch: string,
): Promise<boolean> {
  const remotes = (await git(repoRoot, ["remote"]).catch(() => ""))
    .split("\n")
    .map((r) => r.trim())
    .filter(Boolean);
  const refs = new Set(
    (
      await git(repoRoot, [
        "for-each-ref",
        "--format=%(refname)",
        `refs/heads/${branch}`,
        "refs/remotes",
      ]).catch(() => "")
    ).split("\n"),
  );
  if (
    refs.has(`refs/heads/${branch}`) ||
    remotes.some((r) => refs.has(`refs/remotes/${r}/${branch}`))
  ) {
    return true;
  }
  for (const remote of remotes) {
    const found = await git(
      repoRoot,
      ["ls-remote", "--heads", remote, `refs/heads/${branch}`],
      { env: { GIT_TERMINAL_PROMPT: "0" } },
    ).catch(() => "");
    if (found.trim()) {
      return true;
    }
  }

  return false;
}

/** The PR and its repo, from the source ref's url or an `owner/repo#123` id. */
function sourcePullRequest(
  proposal: Pick<Proposal, "source_ref">,
): { number: number; slug: string } | null {
  const ref = proposal.source_ref;
  if (!ref) {
    return null;
  }
  const fromUrl = pullRequestFromUrl(ref.url);
  if (fromUrl) {
    return fromUrl.ref.kind === "github"
      ? { number: fromUrl.number, slug: fromUrl.ref.path }
      : null;
  }
  // An `owner/repo#123` id names an issue just as well; only a PR source counts.
  if (ref.source_id !== GITHUB_PRS_SOURCE_ID) {
    return null;
  }
  const match = /^([\w.-]+\/[\w.-]+)#(\d+)$/.exec(ref.external_id.trim());

  return match ? { slug: match[1]!, number: Number(match[2]) } : null;
}

/**
 * The head branch of the open PR the proposal came from, when that PR lives
 * in this project's repo and its head does too. A fork's branch is not ours
 * to continue on.
 */
async function pullRequestHeadBranch(
  proposal: Pick<Proposal, "source_ref">,
  repoRoot: string,
): Promise<string | null> {
  const pr = sourcePullRequest(proposal);
  if (!pr) {
    return null;
  }
  const slugs = (await getGithubSlugs(repoRoot)).map((s) => s.toLowerCase());
  if (!slugs.includes(pr.slug.toLowerCase())) {
    return null;
  }
  let raw: string;
  try {
    raw = await githubGet({
      path: `repos/${pr.slug}/pulls/${pr.number}`,
      jq: '[.state, .head.ref, (.head.repo.full_name // "")] | @tsv',
      maxLines: 1,
    });
  } catch {
    return null;
  }
  const [state, head, headRepo] = raw.trim().split("\t");
  if (
    state !== "open" ||
    !head ||
    headRepo?.toLowerCase() !== pr.slug.toLowerCase()
  ) {
    return null;
  }

  return head;
}
