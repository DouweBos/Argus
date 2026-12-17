/** One pull or merge request's detail, as every code host maps it. */

export type CheckConclusion =
  | "action_required"
  | "cancelled"
  | "failure"
  | "neutral"
  | "skipped"
  | "stale"
  | "startup_failure"
  | "success"
  | "timed_out";

export type CheckStatus =
  | "completed"
  | "in_progress"
  | "pending"
  | "queued"
  | "requested"
  | "waiting";

export interface PullRequestFile {
  additions: number;
  changeType: string;
  deletions: number;
  path: string;
}

export interface PullRequestCommit {
  abbreviatedOid: string;
  author: string | null;
  authorAvatarUrl: string | null;
  committedDate: string;
  message: string;
  oid: string;
  statusRollup: string | null;
  url: string;
}

export interface PullRequestCheck {
  conclusion: CheckConclusion | null;
  detailsUrl: string | null;
  name: string;
  status: CheckStatus | null;
  /** Plain status-context description (populated for legacy statuses only). */
  description: string | null;
  /** Branch protection requires it to pass before merging. */
  isRequired: boolean;
}

export type ReactionContent =
  | "CONFUSED"
  | "EYES"
  | "HEART"
  | "HOORAY"
  | "LAUGH"
  | "ROCKET"
  | "THUMBS_DOWN"
  | "THUMBS_UP";

export interface PullRequestReaction {
  content: ReactionContent;
  count: number;
  viewerHasReacted: boolean;
}

export interface PullRequestTextBlock {
  kind: "details" | "markdown";
  summary: string | null;
  markdown: string;
}

export interface PullRequestPerson {
  login: string;
  avatarUrl: string | null;
}

export type PullRequestReviewerState =
  | "APPROVED"
  | "CHANGES_REQUESTED"
  | "COMMENTED"
  | "DISMISSED"
  | "REQUESTED";

export interface PullRequestReviewer {
  login: string;
  avatarUrl: string | null;
  state: PullRequestReviewerState;
}

export interface PullRequestLink {
  number: number;
  title: string;
  state: string;
  isDraft: boolean;
  url: string;
  repo: string;
}

export interface PullRequestLinkedIssue {
  source: "github" | "linear";
  identifier: string;
  title: string | null;
  url: string;
  argusUrl: string | null;
}

export interface InlineReviewComment {
  body: string;
  /** GitHub's pre-rendered HTML — includes autolinks, emoji, task lists. */
  bodyHtml: string;
  createdAt: string;
  id: string;
  path: string | null;
  line: number | null;
  isResolved: boolean;
  url: string;
}

export interface PullRequestComment {
  author: string | null;
  authorAvatarUrl: string | null;
  body: string;
  /** GitHub's pre-rendered HTML — includes autolinks, emoji, task lists. */
  bodyHtml: string;
  createdAt: string;
  id: string;
  /** Inline review comments attached to a `kind === "review"` entry. */
  inlineComments?: InlineReviewComment[];
  kind: "issue" | "review";
  /** Review verdict for `kind === "review"` entries. */
  reviewState?: string;
  url: string;
  bodyBlocks: PullRequestTextBlock[];
  reactions: PullRequestReaction[];
  isAuthor: boolean;
  lastEditedBy: string | null;
  lastEditedAt: string | null;
}

export interface PullRequestDetail {
  nodeId: string;
  additions: number;
  author: string | null;
  authorAvatarUrl: string | null;
  baseRefName: string;
  body: string;
  /** GitHub's pre-rendered HTML — includes autolinks, emoji, task lists. */
  bodyHtml: string;
  changedFiles: number;
  checks: PullRequestCheck[];
  comments: PullRequestComment[];
  commitList: PullRequestCommit[];
  commits: number;
  createdAt: string;
  deletions: number;
  files: PullRequestFile[];
  headRefName: string;
  isDraft: boolean;
  labels: string[];
  merged: boolean;
  mergeable: string;
  number: number;
  repoNameWithOwner: string;
  repoUrl: string;
  state: string;
  title: string;
  updatedAt: string;
  url: string;
  bodyBlocks: PullRequestTextBlock[];
  reactions: PullRequestReaction[];
  lastEditedBy: string | null;
  lastEditedAt: string | null;
  viewerLogin: string | null;
  /** Whether the signed-in user may edit the title and description. */
  viewerCanEdit: boolean;
  /** Whether the signed-in user may merge past branch protection (GitHub's admin merge). */
  viewerCanBypass: boolean;
  reviewDecision: string | null;
  reviewers: PullRequestReviewer[];
  assignees: PullRequestPerson[];
  participants: PullRequestPerson[];
  linkedIssues: PullRequestLinkedIssue[];
  stackedOn: PullRequestLink[];
  stackedBy: PullRequestLink[];
  unresolvedThreads: number;
  headRefExists: boolean;
  lastVisitedAt: string | null;
  repoRoot: string | null;
}

/** A `#123` the code host resolved, in the PR's own repo. */
export interface NumberRef {
  kind: "issue" | "pull_request";
  title: string;
  /** `OPEN` | `CLOSED` | `MERGED`. */
  state: string;
  isDraft: boolean;
  url: string;
}

/** What a code host found beyond the detail itself, for `finishDetail` to use. */
export interface DetailExtras {
  /** The `#123`s mentioned, as resolved in the PR's repo. */
  numbers: Map<number, NumberRef>;
  /** GitLab's `!123`s mentioned. */
  mergeRequests?: Map<number, NumberRef>;
  /** GitHub issues the PR closes. */
  closingIssues: PullRequestLinkedIssue[];
}
