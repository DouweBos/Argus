import { z } from "zod";

export const PullRequestReason = z.enum([
  "author",
  "commenter",
  "mentioned",
  "reviewer",
  "team",
]);
export type PullRequestReason = z.infer<typeof PullRequestReason>;

export const InterestingPullRequest = z.object({
  author: z.string().nullable(),
  authorAvatarUrl: z.string().nullable(),
  baseRefName: z.string(),
  createdAt: z.string(),
  headRefName: z.string(),
  isDraft: z.boolean(),
  number: z.number(),
  reasons: z.array(PullRequestReason),
  repoNameWithOwner: z.string(),
  /** Absolute path of the Argus-open project this PR's repo maps to. */
  repoRoot: z.string(),
  repoUrl: z.string(),
  /** `APPROVED` | `CHANGES_REQUESTED` | `REVIEW_REQUIRED` | null. */
  reviewDecision: z.string().nullable(),
  title: z.string(),
  updatedAt: z.string(),
  url: z.string(),
});
export type InterestingPullRequest = z.infer<typeof InterestingPullRequest>;

export const CheckConclusion = z.enum([
  "action_required",
  "cancelled",
  "failure",
  "neutral",
  "skipped",
  "stale",
  "startup_failure",
  "success",
  "timed_out",
]);
export type CheckConclusion = z.infer<typeof CheckConclusion>;

export const CheckStatus = z.enum([
  "completed",
  "in_progress",
  "pending",
  "queued",
  "requested",
  "waiting",
]);
export type CheckStatus = z.infer<typeof CheckStatus>;

export const PullRequestFile = z.object({
  additions: z.number(),
  changeType: z.string(),
  deletions: z.number(),
  path: z.string(),
});
export type PullRequestFile = z.infer<typeof PullRequestFile>;

export const PullRequestCommit = z.object({
  abbreviatedOid: z.string(),
  author: z.string().nullable(),
  authorAvatarUrl: z.string().nullable(),
  committedDate: z.string(),
  message: z.string(),
  oid: z.string(),
  statusRollup: z.string().nullable(),
  url: z.string(),
});
export type PullRequestCommit = z.infer<typeof PullRequestCommit>;

export const PullRequestCheck = z.object({
  conclusion: CheckConclusion.nullable(),
  detailsUrl: z.string().nullable(),
  name: z.string(),
  status: CheckStatus.nullable(),
  /** Plain status-context description (populated for legacy statuses only). */
  description: z.string().nullable(),
  /** Branch protection requires it to pass before merging. */
  isRequired: z.boolean(),
});
export type PullRequestCheck = z.infer<typeof PullRequestCheck>;

export const ReactionContent = z.enum([
  "THUMBS_UP",
  "THUMBS_DOWN",
  "LAUGH",
  "HOORAY",
  "CONFUSED",
  "HEART",
  "ROCKET",
  "EYES",
]);
export type ReactionContent = z.infer<typeof ReactionContent>;

/** One emoji under a comment or the description; only emoji with a count are sent. */
export const PullRequestReaction = z.object({
  content: ReactionContent,
  count: z.number(),
  /** The signed-in user is one of `count`. */
  viewerHasReacted: z.boolean(),
});
export type PullRequestReaction = z.infer<typeof PullRequestReaction>;

/**
 * A body as blocks to draw: markdown with HTML comments removed, inline HTML
 * turned into markdown and `#123` / Linear ids into `argus://` pills, and each
 * top-level `<details>` as its own collapsed block.
 */
export const PullRequestTextBlock = z.object({
  kind: z.enum(["markdown", "details"]),
  /** The `<summary>` of a `details` block, as inline markdown. */
  summary: z.string().nullable(),
  markdown: z.string(),
});
export type PullRequestTextBlock = z.infer<typeof PullRequestTextBlock>;

export const PullRequestPerson = z.object({
  login: z.string(),
  avatarUrl: z.string().nullable(),
});
export type PullRequestPerson = z.infer<typeof PullRequestPerson>;

export const PullRequestReviewerState = z.enum([
  "APPROVED",
  "CHANGES_REQUESTED",
  "COMMENTED",
  "DISMISSED",
  "REQUESTED",
]);
export type PullRequestReviewerState = z.infer<typeof PullRequestReviewerState>;

/** A reviewer's latest verdict, or `REQUESTED` while they owe one. */
export const PullRequestReviewer = z.object({
  login: z.string(),
  avatarUrl: z.string().nullable(),
  state: PullRequestReviewerState,
});
export type PullRequestReviewer = z.infer<typeof PullRequestReviewer>;

/** Another PR or MR in the same repo this one is stacked on or under. */
export const PullRequestLink = z.object({
  number: z.number(),
  title: z.string(),
  /** `OPEN` | `CLOSED` | `MERGED`. */
  state: z.string(),
  isDraft: z.boolean(),
  url: z.string(),
  repo: z.string(),
});
export type PullRequestLink = z.infer<typeof PullRequestLink>;

/** A GitHub issue the PR closes, or a Linear issue it names. */
export const PullRequestLinkedIssue = z.object({
  source: z.enum(["github", "linear"]),
  /** `#42` or `ENG-123`. */
  identifier: z.string(),
  title: z.string().nullable(),
  url: z.string(),
  /** What opens it in Argus; null when Argus has no screen for it. */
  argusUrl: z.string().nullable(),
});
export type PullRequestLinkedIssue = z.infer<typeof PullRequestLinkedIssue>;

export const InlineReviewComment = z.object({
  body: z.string(),
  /** GitHub's pre-rendered HTML — includes autolinks, emoji, task lists. */
  bodyHtml: z.string(),
  createdAt: z.string(),
  id: z.string(),
  /** The file it is on; null when the code host didn't say. */
  path: z.string().nullable(),
  line: z.number().nullable(),
  /** Its thread was resolved. */
  isResolved: z.boolean(),
  url: z.string(),
});
export type InlineReviewComment = z.infer<typeof InlineReviewComment>;

export const PullRequestComment = z.object({
  author: z.string().nullable(),
  authorAvatarUrl: z.string().nullable(),
  body: z.string(),
  /** GitHub's pre-rendered HTML — includes autolinks, emoji, task lists. */
  bodyHtml: z.string(),
  createdAt: z.string(),
  id: z.string(),
  /** Inline review comments attached to a `kind === "review"` entry. */
  inlineComments: z.array(InlineReviewComment).optional(),
  kind: z.enum(["issue", "review"]),
  /** Review verdict for `kind === "review"` entries. */
  reviewState: z.string().optional(),
  url: z.string(),
  bodyBlocks: z.array(PullRequestTextBlock),
  reactions: z.array(PullRequestReaction),
  /** The commenter opened the pull request. */
  isAuthor: z.boolean(),
  lastEditedBy: z.string().nullable(),
  lastEditedAt: z.string().nullable(),
});
export type PullRequestComment = z.infer<typeof PullRequestComment>;

export const PullRequestDetail = z.object({
  /** The code host's id for it, which reactions are addressed by. */
  nodeId: z.string(),
  additions: z.number(),
  author: z.string().nullable(),
  authorAvatarUrl: z.string().nullable(),
  baseRefName: z.string(),
  body: z.string(),
  /** GitHub's pre-rendered HTML — includes autolinks, emoji, task lists. */
  bodyHtml: z.string(),
  changedFiles: z.number(),
  checks: z.array(PullRequestCheck),
  comments: z.array(PullRequestComment),
  commitList: z.array(PullRequestCommit),
  commits: z.number(),
  createdAt: z.string(),
  deletions: z.number(),
  files: z.array(PullRequestFile),
  headRefName: z.string(),
  isDraft: z.boolean(),
  labels: z.array(z.string()),
  merged: z.boolean(),
  mergeable: z.string(),
  number: z.number(),
  repoNameWithOwner: z.string(),
  repoUrl: z.string(),
  state: z.string(),
  title: z.string(),
  updatedAt: z.string(),
  url: z.string(),
  bodyBlocks: z.array(PullRequestTextBlock),
  reactions: z.array(PullRequestReaction),
  lastEditedBy: z.string().nullable(),
  lastEditedAt: z.string().nullable(),
  /** The code host's signed-in user, for "Mine" and whose reactions are whose. */
  viewerLogin: z.string().nullable(),
  /** Whether the signed-in user may edit the description. */
  viewerCanEdit: z.boolean().default(false),
  /** Whether the signed-in user may merge past branch protection (GitHub only). */
  viewerCanBypass: z.boolean().default(false),
  /** `APPROVED` | `CHANGES_REQUESTED` | `REVIEW_REQUIRED` | null. */
  reviewDecision: z.string().nullable(),
  reviewers: z.array(PullRequestReviewer),
  assignees: z.array(PullRequestPerson),
  participants: z.array(PullRequestPerson),
  linkedIssues: z.array(PullRequestLinkedIssue),
  stackedOn: z.array(PullRequestLink),
  stackedBy: z.array(PullRequestLink),
  /** Review threads still open. */
  unresolvedThreads: z.number(),
  /** The head branch is still on the remote (false once deleted after a merge). */
  headRefExists: z.boolean(),
  /** When this host last showed it, before this look; null on a first visit. */
  lastVisitedAt: z.string().nullable(),
  /** The Argus project holding this repo; null when none does. */
  repoRoot: z.string().nullable(),
});
export type PullRequestDetail = z.infer<typeof PullRequestDetail>;

export const PullRequestMergeStrategy = z.enum(["merge", "rebase", "squash"]);
export type PullRequestMergeStrategy = z.infer<typeof PullRequestMergeStrategy>;

export const CreatedPullRequest = z.object({
  number: z.number(),
  url: z.string(),
});
export type CreatedPullRequest = z.infer<typeof CreatedPullRequest>;

export const GhIssue = z.object({ number: z.number(), title: z.string() });
export type GhIssue = z.infer<typeof GhIssue>;
