import { z } from "zod";
import {
  CreatedPullRequest,
  GhIssue,
  InterestingPullRequest,
  PullRequestDetail,
  PullRequestMergeStrategy,
  ReactionContent,
} from "../models/github";
import { type CommandSpec, Void } from "./spec";

const PullRequestRef = z.object({
  owner: z.string(),
  repo: z.string(),
  number: z.number(),
});
const RepoRoot = z.object({ repoRoot: z.string() });

export const GITHUB_COMMANDS = {
  list_interesting_pull_requests: {
    tier: "admin",
    params: z.object({ repoRoots: z.array(z.string()).default([]) }),
    result: z.array(InterestingPullRequest),
  },
  get_pull_request_detail: {
    tier: "admin",
    params: PullRequestRef,
    result: PullRequestDetail,
  },
  /** The unified diff as `gh pr diff` prints it. */
  get_pull_request_diff: {
    tier: "admin",
    params: PullRequestRef,
    result: z.string(),
  },
  /** Null when the repo has no PR template. */
  read_pr_template: {
    tier: "admin",
    params: RepoRoot,
    result: z.string().nullable(),
  },
  /** Null when Claude could not fill the template. */
  autofill_pr_template: {
    tier: "admin",
    params: z.object({
      sessionId: z.string(),
      title: z.string(),
      baseBranch: z.string(),
    }),
    result: z.string().nullable(),
  },
  gh_pr_create: {
    tier: "admin",
    params: RepoRoot.extend({
      title: z.string(),
      body: z.string(),
      base: z.string(),
      head: z.string(),
      draft: z.boolean().default(false),
    }),
    result: CreatedPullRequest,
  },
  gh_pr_comment: {
    tier: "admin",
    params: PullRequestRef.extend({ body: z.string() }),
    result: Void,
  },
  gh_pr_merge: {
    tier: "admin",
    params: PullRequestRef.extend({ strategy: PullRequestMergeStrategy }),
    result: Void,
  },
  gh_pr_close: { tier: "admin", params: PullRequestRef, result: Void },
  gh_pr_reopen: { tier: "admin", params: PullRequestRef, result: Void },
  /** Out of draft. */
  gh_pr_ready: { tier: "admin", params: PullRequestRef, result: Void },
  /** Replaces the description with `body` (markdown). */
  gh_pr_edit_body: {
    tier: "admin",
    params: PullRequestRef.extend({ body: z.string() }),
    result: Void,
  },
  /** The head branch, off the remote, once merged. */
  gh_pr_delete_branch: { tier: "admin", params: PullRequestRef, result: Void },
  /** Adds the viewer's reaction, or takes it away when `reacted`. */
  gh_pr_toggle_reaction: {
    tier: "admin",
    params: PullRequestRef.extend({
      /** The PR's `nodeId`, or a comment's `id`. */
      subjectId: z.string(),
      content: ReactionContent,
      reacted: z.boolean(),
    }),
    result: Void,
  },
  /** A session on the head branch, with an agent asked to merge the base and resolve the conflicts. */
  gh_pr_resolve_conflicts: {
    tier: "admin",
    params: PullRequestRef,
    result: z.object({ sessionId: z.string() }),
  },
  /** Records a look, so the next one's `lastVisitedAt` marks what's new since. */
  mark_pull_request_visited: {
    tier: "admin",
    params: PullRequestRef,
    result: Void,
  },
  /** Empty when `gh` is missing or not authenticated. */
  gh_list_issues: {
    tier: "admin",
    params: RepoRoot,
    result: z.array(GhIssue),
  },
} as const satisfies Record<string, CommandSpec>;
