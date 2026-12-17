import { z } from "zod";
import {
  CiAnnotation,
  CiDispatchForm,
  CiArtifact,
  CiJob,
  CiJobLog,
  CiRun,
  CiRunPage,
  CiRunQuery,
  CiWorkflow,
} from "../models/ci";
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
const CiRunRef = RepoRoot.extend({ runId: z.number().int().positive() });
const CiJobRef = RepoRoot.extend({ jobId: z.number().int().positive() });
export const CiDispatch = RepoRoot.extend({
  workflowId: z.number().int().positive(),
  ref: z.string().min(1),
  inputs: z.record(z.string(), z.string()).default({}),
});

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
    params: PullRequestRef.extend({
      strategy: PullRequestMergeStrategy,
      /** Merge past branch protection (`gh pr merge --admin`, GitHub only). */
      bypass: z.boolean().optional(),
    }),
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
  /** GitHub Actions: every `ci_*` command throws when `gh` is missing or the repo isn't on GitHub. */
  ci_list_workflows: {
    tier: "admin",
    params: RepoRoot,
    result: z.array(CiWorkflow),
  },
  ci_list_runs: {
    tier: "admin",
    params: RepoRoot.extend({ query: CiRunQuery }),
    result: CiRunPage,
  },
  ci_get_run: { tier: "admin", params: CiRunRef, result: CiRun },
  /** The latest attempt's jobs, steps included. */
  ci_list_jobs: { tier: "admin", params: CiRunRef, result: z.array(CiJob) },
  ci_job_annotations: {
    tier: "admin",
    params: CiJobRef,
    result: z.array(CiAnnotation),
  },
  /** Plain text, capped to its tail; only there once the job has finished. */
  ci_job_log: { tier: "admin", params: CiJobRef, result: CiJobLog },
  ci_list_artifacts: {
    tier: "admin",
    params: CiRunRef,
    result: z.array(CiArtifact),
  },
  /** Saves the artifact's zip at `destination` on the host's disk. */
  ci_download_artifact: {
    tier: "admin",
    params: RepoRoot.extend({
      artifactId: z.number().int().positive(),
      destination: z.string().min(1),
    }),
    result: Void,
  },
  /**
   * Downloads the zip next to the host for a client on another machine to
   * pull with `ci_read_staged_artifact` and save on its own disk.
   */
  ci_stage_artifact: {
    tier: "admin",
    params: RepoRoot.extend({ artifactId: z.number().int().positive() }),
    result: z.object({ token: z.string(), size: z.number() }),
  },
  /** Base64, at most 4 MB per chunk. */
  ci_read_staged_artifact: {
    tier: "admin",
    params: z.object({
      token: z.string(),
      offset: z.number().int().nonnegative(),
      length: z.number().int().positive(),
    }),
    result: z.object({ data: z.string(), eof: z.boolean() }),
  },
  ci_release_staged_artifact: {
    tier: "admin",
    params: z.object({ token: z.string() }),
    result: Void,
  },
  ci_rerun: {
    tier: "admin",
    params: CiRunRef.extend({ failedOnly: z.boolean().default(false) }),
    result: Void,
  },
  ci_cancel: { tier: "admin", params: CiRunRef, result: Void },
  /** The workflow's definition at `ref`, to read the inputs it asks for. */
  ci_workflow_file: {
    tier: "admin",
    params: RepoRoot.extend({
      path: z.string().min(1),
      ref: z.string().min(1),
    }),
    result: z.string(),
  },
  /** The `workflow_dispatch` inputs the workflow asks for at `ref`. */
  ci_dispatch_form: {
    tier: "admin",
    params: RepoRoot.extend({
      path: z.string().min(1),
      ref: z.string().min(1),
    }),
    result: CiDispatchForm,
  },
  /** GitHub doesn't say which run a dispatch became. */
  ci_dispatch: {
    tier: "admin",
    params: CiDispatch,
    result: Void,
  },
} as const satisfies Record<string, CommandSpec>;
