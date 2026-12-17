import { z } from "zod";

/** Where a run, job or step stands; GitHub's status + conclusion fold into one. */
export const CiStatus = z.enum([
  "queued",
  "in_progress",
  "success",
  "failure",
  "cancelled",
  "skipped",
  "neutral",
]);
export type CiStatus = z.infer<typeof CiStatus>;

export const CiWorkflow = z.object({
  id: z.number(),
  name: z.string(),
  /** e.g. `.github/workflows/ci.yml`. */
  path: z.string(),
  /** False for workflows disabled on GitHub. */
  enabled: z.boolean(),
});
export type CiWorkflow = z.infer<typeof CiWorkflow>;

export const CiRun = z.object({
  id: z.number(),
  /** The workflow's own counter, shown as `#12`. */
  number: z.number(),
  attempt: z.number(),
  title: z.string(),
  workflowId: z.number(),
  workflowName: z.string(),
  workflowPath: z.string(),
  /** `push`, `pull_request`, `workflow_dispatch`, … */
  event: z.string(),
  branch: z.string().nullable(),
  headSha: z.string(),
  status: CiStatus,
  actor: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  /** When this attempt began; null while queued. */
  startedAt: z.string().nullable(),
  url: z.string(),
});
export type CiRun = z.infer<typeof CiRun>;

export const CiStep = z.object({
  /** Position in the job, from 1. */
  number: z.number(),
  name: z.string(),
  status: CiStatus,
  startedAt: z.string().nullable(),
  completedAt: z.string().nullable(),
});
export type CiStep = z.infer<typeof CiStep>;

export const CiJob = z.object({
  id: z.number(),
  runId: z.number(),
  name: z.string(),
  status: CiStatus,
  startedAt: z.string().nullable(),
  completedAt: z.string().nullable(),
  steps: z.array(CiStep),
  url: z.string(),
});
export type CiJob = z.infer<typeof CiJob>;

export const CiAnnotationLevel = z.enum(["failure", "warning", "notice"]);
export type CiAnnotationLevel = z.infer<typeof CiAnnotationLevel>;

export const CiAnnotation = z.object({
  level: CiAnnotationLevel,
  title: z.string().nullable(),
  message: z.string(),
  /** Null for notes about the job itself. */
  path: z.string().nullable(),
  line: z.number().nullable(),
});
export type CiAnnotation = z.infer<typeof CiAnnotation>;

export const CiArtifact = z.object({
  id: z.number(),
  name: z.string(),
  sizeInBytes: z.number(),
  expired: z.boolean(),
  createdAt: z.string(),
  expiresAt: z.string().nullable(),
  /** `sha256:…`; null for artifacts uploaded before GitHub recorded one. */
  digest: z.string().nullable(),
});
export type CiArtifact = z.infer<typeof CiArtifact>;

/** Which runs to list; absent fields don't filter. */
export const CiRunQuery = z.object({
  workflowId: z.number().int().positive().optional(),
  branch: z.string().min(1).max(255).optional(),
  status: CiStatus.optional(),
  event: z.string().min(1).max(64).optional(),
  limit: z.number().int().min(1).max(100).default(30),
  /** From 1. */
  page: z.number().int().min(1).default(1),
});
export type CiRunQuery = z.infer<typeof CiRunQuery>;

export const CiRunPage = z.object({
  runs: z.array(CiRun),
  /** Matching runs on GitHub, across every page. */
  totalCount: z.number(),
});
export type CiRunPage = z.infer<typeof CiRunPage>;

export const CiJobLog = z.object({
  text: z.string(),
  /** The log was longer and `text` is its tail. */
  truncated: z.boolean(),
});
export type CiJobLog = z.infer<typeof CiJobLog>;

export const CiDispatchInputType = z.enum([
  "string",
  "boolean",
  "number",
  "environment",
  "choice",
]);
export type CiDispatchInputType = z.infer<typeof CiDispatchInputType>;

/** One input a manually started workflow asks for. */
export const CiDispatchInput = z.object({
  name: z.string(),
  description: z.string(),
  required: z.boolean(),
  /** As GitHub wants it sent: booleans are `"true"` / `"false"`. */
  default: z.string(),
  type: CiDispatchInputType,
  /** A `choice` input's options; empty otherwise. */
  options: z.array(z.string()),
});
export type CiDispatchInput = z.infer<typeof CiDispatchInput>;

/** What a workflow file says about starting it by hand. */
export const CiDispatchForm = z.object({
  /** It has a `workflow_dispatch` trigger. */
  dispatchable: z.boolean(),
  inputs: z.array(CiDispatchInput),
  /** The file couldn't be parsed as YAML. */
  unreadable: z.boolean(),
});
export type CiDispatchForm = z.infer<typeof CiDispatchForm>;

/** An artifact's zip, for a phone to save or share. */
export const CiArtifactFile = z.object({
  name: z.string(),
  /** Base64 of the zip. */
  data: z.string(),
  size: z.number(),
});
export type CiArtifactFile = z.infer<typeof CiArtifactFile>;

/** One job or check in a chat card; the run card and a pull request's checks share it. */
export const CiCardRow = z.object({
  /** Unique within its card. */
  id: z.string(),
  name: z.string(),
  status: CiStatus,
  startedAt: z.string().nullable(),
  completedAt: z.string().nullable(),
  /** The step running now, or the one that failed. */
  step: z
    .object({ name: z.string(), number: z.number(), count: z.number() })
    .nullable(),
  /** An Actions job's run and job, to open its log; null for other checks. */
  runId: z.number().nullable(),
  jobId: z.number().nullable(),
  /** The job on GitHub, or a check's details page. */
  url: z.string().nullable(),
  /** A status or check's own one-liner, for checks outside Actions. */
  description: z.string().nullable(),
  /** An Actions job's workflow and the event that ran it, for `Workflow / Job (event)`; null for other checks. */
  workflow: z.string().nullable(),
  event: z.string().nullable(),
});
export type CiCardRow = z.infer<typeof CiCardRow>;

/** Why a card can't show its run or checks. */
export const CiCardUnavailable = z.enum(["no_gh", "not_found", "rate_limited"]);
export type CiCardUnavailable = z.infer<typeof CiCardUnavailable>;

/** Where chat linked or watched a card from, or a pull request's checks list, for telemetry. */
export const CiCardSource = z.enum(["message", "tool_call", "pull_request"]);
export type CiCardSource = z.infer<typeof CiCardSource>;

/** A run's live card: the run and its jobs, failed first. */
export const CiRunCard = z.object({
  /** `owner/repo` the card read; null when nothing named one. */
  repo: z.string().nullable(),
  run: CiRun.nullable(),
  rows: z.array(CiCardRow),
  unavailable: CiCardUnavailable.nullable(),
  /** The session whose Actions route opens the run; null opens it on GitHub. */
  sessionId: z.string().nullable(),
});
export type CiRunCard = z.infer<typeof CiRunCard>;

/** A pull request's checks on its head commit, as card rows. */
export const CiChecksCard = z.object({
  /** `owner/repo` and the pull request the card read; null when nothing named them. */
  repo: z.string().nullable(),
  number: z.number().nullable(),
  headSha: z.string().nullable(),
  rows: z.array(CiCardRow),
  unavailable: CiCardUnavailable.nullable(),
  /** The session whose Actions route opens a check's run; null opens it on GitHub. */
  sessionId: z.string().nullable(),
});
export type CiChecksCard = z.infer<typeof CiChecksCard>;
