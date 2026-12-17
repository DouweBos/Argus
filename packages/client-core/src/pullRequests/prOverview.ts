/**
 * A pull request's Overview: the merge box's verdict and cells, the timeline
 * with commits on the rail and a New divider, the sidebar's Activity line and
 * reaction toggling. The TS twin of ArgusCore's `PullRequestVerdict` and
 * `PullRequestTimeline`; the tests share their vectors.
 */

import type {
  RemotePullRequestComment,
  RemotePullRequestCommit,
  RemotePullRequestDetail,
  RemotePullRequestReaction,
} from "@argus/remote-protocol";
import { checkTone } from "./labels";

export type VerdictKind =
  | "changes_requested"
  | "checks_failing"
  | "checks_pending"
  | "closed"
  | "conflicts"
  | "draft"
  | "merged"
  | "ready"
  | "review_required";

/** `merged` is GitHub's merged purple. */
export type VerdictTone =
  | "accent"
  | "danger"
  | "merged"
  | "muted"
  | "success"
  | "warning";

export type VerdictAction =
  | "delete_branch"
  | "merge"
  | "ready_for_review"
  | "reopen"
  | "resolve_in_session"
  | "view_checks";

export interface PullRequestVerdict {
  kind: VerdictKind;
  tone: VerdictTone;
  headline: string;
  reason: string;
  action: VerdictAction | null;
}

/** What the verdict needs; the wire detail satisfies it. */
export type VerdictInput = Pick<
  RemotePullRequestDetail,
  | "base_ref"
  | "checks"
  | "head_ref_exists"
  | "is_draft"
  | "mergeable"
  | "merged"
  | "review_decision"
  | "state"
>;

export function isGitLabUrl(url: string | null | undefined): boolean {
  return !!url && (url.includes("/-/merge_requests/") || /gitlab/i.test(url));
}

/** "GitHub" or "GitLab", for "Open on …" and confirmations. */
export function codeHostName(url: string | null | undefined): string {
  return isGitLabUrl(url) ? "GitLab" : "GitHub";
}

/** `#123` on GitHub, `!123` on GitLab. */
export function pullRequestRefLabel(
  number: number,
  url?: string | null,
): string {
  return `${isGitLabUrl(url) ? "!" : "#"}${number}`;
}

/** The window title: `repo #123`, never the PR's own title, which the header shows. */
export function pullRequestWindowTitle(
  repo: string,
  number: number,
  url?: string | null,
): string {
  return `${repo.split("/").pop() ?? repo} ${pullRequestRefLabel(number, url)}`;
}

export function verdictActionTitle(action: VerdictAction): string {
  switch (action) {
    case "resolve_in_session":
      return "Resolve in a session";
    case "view_checks":
      return "View checks";
    case "ready_for_review":
      return "Ready for review";
    case "merge":
      return "Merge";
    case "delete_branch":
      return "Delete branch";
    case "reopen":
      return "Reopen";
  }
}

export function closeTitle(url?: string | null): string {
  return isGitLabUrl(url) ? "Close merge request" : "Close pull request";
}

/** The merge box's Checks cell. */
export interface PrChecksCell {
  total: number;
  passed: number;
  failing: number;
  /** Required ones still running, or every running one when the repo requires none. */
  pending: number;
  countsRequired: boolean;
  pendingText: string | null;
  label: string;
  /** 0–1: passed of total. */
  progress: number;
}

function pendingWords(pending: number, countsRequired: boolean): string | null {
  if (pending === 0) {
    return null;
  }
  if (countsRequired) {
    return `${pending} required pending`;
  }

  return pending === 1 ? "1 check pending" : `${pending} checks pending`;
}

function filtered(
  pr: PrTimelineInput,
  filter: PrTimelineFilter,
): RemotePullRequestComment[] {
  switch (filter) {
    case "unresolved":
      return pr.comments.filter(isUnresolved);
    case "mine":
      return pr.comments.filter(
        (c) => !!c.author && c.author === pr.viewer_login,
      );
    case "all":
      return pr.comments;
  }
}

export function checksCell(checks: VerdictInput["checks"]): PrChecksCell {
  const tones = checks.map((c) => checkTone(c.conclusion, c.status));
  const countsRequired = checks.some((c) => c.required);
  const passed = tones.filter((t) => t === "success").length;
  const failing = tones.filter((t) => t === "error").length;
  const pending = checks.filter(
    (c, i) => tones[i] === "warning" && (!countsRequired || c.required),
  ).length;
  const pendingText = pendingWords(pending, countsRequired);
  const total = checks.length;
  const label =
    failing > 0
      ? `${failing} failing`
      : (pendingText ?? (total > 0 ? `All ${total} passed` : "No checks"));

  return {
    total,
    passed,
    failing,
    pending,
    countsRequired,
    pendingText,
    label,
    progress: total === 0 ? 0 : passed / total,
  };
}

interface Blocker extends Omit<PullRequestVerdict, "reason"> {
  short: string;
  reason: string;
}

function blockers(pr: VerdictInput): Blocker[] {
  const out: Blocker[] = [];
  if (pr.mergeable === "CONFLICTING") {
    out.push({
      kind: "conflicts",
      tone: "danger",
      headline: "Merge conflicts",
      short: "conflicts",
      reason: `Resolve the conflicts with ${pr.base_ref} before this can merge.`,
      action: "resolve_in_session",
    });
  }
  const cell = checksCell(pr.checks);
  if (cell.failing > 0) {
    const text =
      cell.failing === 1 ? "1 check failing" : `${cell.failing} checks failing`;
    out.push({
      kind: "checks_failing",
      tone: "danger",
      headline: text,
      short: text,
      reason: "Fix the failing checks before merging.",
      action: "view_checks",
    });
  }
  if (pr.review_decision === "CHANGES_REQUESTED") {
    out.push({
      kind: "changes_requested",
      tone: "danger",
      headline: "Changes requested",
      short: "changes requested",
      reason: "A reviewer asked for changes.",
      action: null,
    });
  }
  if (cell.pendingText) {
    out.push({
      kind: "checks_pending",
      tone: "warning",
      headline: cell.pendingText,
      short: cell.pendingText.toLowerCase(),
      reason: "Waiting for checks to finish.",
      action: null,
    });
  }
  if (pr.review_decision === "REVIEW_REQUIRED") {
    out.push({
      kind: "review_required",
      tone: "warning",
      headline: "Review required",
      short: "review required",
      reason: "At least one approving review is required.",
      action: null,
    });
  }
  if (pr.is_draft) {
    out.push({
      kind: "draft",
      tone: "muted",
      headline: "Draft",
      short: "draft",
      reason: "Mark it ready for review when it's done.",
      action: "ready_for_review",
    });
  }

  return out;
}

/** The worst blocker is the headline; the reason lists the rest. */
export function pullRequestVerdict(pr: VerdictInput): PullRequestVerdict {
  if (pr.merged) {
    return {
      kind: "merged",
      tone: "merged",
      headline: `Merged into ${pr.base_ref}`,
      reason: pr.head_ref_exists
        ? "The branch can be deleted."
        : "The branch was deleted.",
      action: pr.head_ref_exists ? "delete_branch" : null,
    };
  }
  if (pr.state === "CLOSED") {
    return {
      kind: "closed",
      tone: "muted",
      headline: "Closed without merge",
      reason: "Reopen it to carry on.",
      action: "reopen",
    };
  }
  const [first, ...rest] = blockers(pr);
  if (!first) {
    return {
      kind: "ready",
      tone: "success",
      headline: "Ready to merge",
      reason: "Nothing blocks merging.",
      action: "merge",
    };
  }

  return {
    kind: first.kind,
    tone: first.tone,
    headline: first.headline,
    reason:
      rest.length === 0
        ? first.reason
        : `Also: ${rest.map((b) => b.short).join(", ")}`,
    action: first.action,
  };
}

/** The merge box's Reviews cell. */
export function reviewsCell(
  reviewers: RemotePullRequestDetail["reviewers"],
): string {
  const count = (state: string) =>
    reviewers.filter((r) => r.state === state).length;
  const approved = count("APPROVED");
  const changes = count("CHANGES_REQUESTED");
  const requested = count("REQUESTED");
  const parts: string[] = [];
  if (approved > 0) {
    parts.push(approved === 1 ? "1 approval" : `${approved} approvals`);
  }
  if (changes > 0) {
    parts.push(
      changes === 1 ? "1 change requested" : `${changes} changes requested`,
    );
  }
  if (parts.length > 0) {
    return parts.join(" · ");
  }

  return requested > 0 ? `${requested} requested` : "No reviews";
}

/** The merge box's Comments cell. */
export function commentsCell(
  pr: Pick<RemotePullRequestDetail, "comments" | "unresolved_threads">,
): string {
  if (pr.unresolved_threads > 0) {
    return `${pr.unresolved_threads} unresolved`;
  }

  return pr.comments.length === 1
    ? "1 comment"
    : `${pr.comments.length} comments`;
}

export type PrTimelineFilter = "all" | "mine" | "unresolved";

export const TIMELINE_FILTERS: { value: PrTimelineFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "unresolved", label: "Unresolved" },
  { value: "mine", label: "Mine" },
];

export type PrTimelineEntry =
  | { kind: "comment"; id: string; comment: RemotePullRequestComment }
  /** Consecutive commits, which stay together on the rail. */
  | { kind: "commits"; id: string; commits: RemotePullRequestCommit[] }
  /** Sits above the first entry newer than the last look. */
  | { kind: "new"; id: "new" };

export type PrTimelineInput = Pick<
  RemotePullRequestDetail,
  "comments" | "commits" | "viewer_login"
>;

function time(iso: string | null | undefined): number {
  const t = iso ? Date.parse(iso) : Number.NaN;

  return Number.isNaN(t) ? Number.NEGATIVE_INFINITY : t;
}

export function isUnresolved(comment: RemotePullRequestComment): boolean {
  return comment.inline_comments.some((c) => !c.is_resolved);
}

/**
 * Oldest first; commits only under All. `lastVisit` is pinned when the screen
 * opens, so a refresh doesn't move the divider.
 */
export function pullRequestTimeline(
  pr: PrTimelineInput,
  filter: PrTimelineFilter,
  lastVisit: string | null,
): PrTimelineEntry[] {
  const comments = filtered(pr, filter);
  type Item =
    | { kind: "comment"; at: number; comment: RemotePullRequestComment }
    | { kind: "commit"; at: number; commit: RemotePullRequestCommit };
  const items: Item[] = comments.map((comment) => ({
    kind: "comment",
    at: time(comment.created_at),
    comment,
  }));
  if (filter === "all") {
    items.push(
      ...pr.commits.map(
        (commit): Item => ({ kind: "commit", at: time(commit.date), commit }),
      ),
    );
  }
  // Array.sort is stable: at the same instant, comments stay first.
  items.sort((a, b) => a.at - b.at);

  const since = lastVisit ? time(lastVisit) : null;
  const out: PrTimelineEntry[] = [];
  let run: RemotePullRequestCommit[] = [];
  let dividerPlaced = since === null;
  const flush = () => {
    if (run.length > 0) {
      out.push({ kind: "commits", id: `k:${run[0].oid}`, commits: run });
      run = [];
    }
  };
  for (const item of items) {
    if (!dividerPlaced && since !== null && item.at > since) {
      flush();
      out.push({ kind: "new", id: "new" });
      dividerPlaced = true;
    }
    if (item.kind === "commit") {
      run.push(item.commit);
    } else {
      flush();
      out.push({
        kind: "comment",
        id: `c:${item.comment.id}`,
        comment: item.comment,
      });
    }
  }
  flush();

  return out;
}

/** The sidebar's Activity line: what others said and what was pushed since the last look. */
export function pullRequestActivity(
  pr: PrTimelineInput,
  lastVisit: string | null,
): string {
  if (!lastVisit) {
    return "First visit";
  }
  const since = time(lastVisit);
  const comments = pr.comments.filter(
    (c) => time(c.created_at) > since && c.author !== pr.viewer_login,
  ).length;
  const commits = pr.commits.filter((c) => time(c.date) > since).length;
  const parts: string[] = [];
  if (comments > 0) {
    parts.push(comments === 1 ? "1 new comment" : `${comments} new comments`);
  }
  if (commits > 0) {
    parts.push(commits === 1 ? "1 new commit" : `${commits} new commits`);
  }

  return parts.length === 0 ? "No new activity" : parts.join(" · ");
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

/** GitHub's order, which the picker and the row keep. */
export const REACTION_CONTENTS: ReactionContent[] = [
  "THUMBS_UP",
  "THUMBS_DOWN",
  "LAUGH",
  "HOORAY",
  "CONFUSED",
  "HEART",
  "ROCKET",
  "EYES",
];

const REACTION_EMOJI: Record<ReactionContent, string> = {
  THUMBS_UP: "\u{1F44D}",
  THUMBS_DOWN: "\u{1F44E}",
  LAUGH: "\u{1F604}",
  HOORAY: "\u{1F389}",
  CONFUSED: "\u{1F615}",
  HEART: "❤️",
  ROCKET: "\u{1F680}",
  EYES: "\u{1F440}",
};

/** The code host's emoji for a reaction: content, not decoration. */
export function reactionEmoji(content: string): string {
  return REACTION_EMOJI[content as ReactionContent] ?? content;
}

export function isReactionContent(content: string): content is ReactionContent {
  return content in REACTION_EMOJI;
}

export function reactionName(content: string): string {
  return content.replace("_", " ").toLowerCase();
}

/** The viewer's own reaction added, or taken away when it was theirs. */
export function toggledReactions(
  reactions: RemotePullRequestReaction[],
  content: string,
): RemotePullRequestReaction[] {
  const i = reactions.findIndex((r) => r.content === content);
  if (i < 0) {
    return [...reactions, { content, count: 1, viewer_has_reacted: true }].sort(
      (a, b) =>
        REACTION_CONTENTS.indexOf(a.content as ReactionContent) -
        REACTION_CONTENTS.indexOf(b.content as ReactionContent),
    );
  }
  const r = reactions[i];
  const next = {
    ...r,
    count: r.count + (r.viewer_has_reacted ? -1 : 1),
    viewer_has_reacted: !r.viewer_has_reacted,
  };

  return next.count <= 0
    ? reactions.filter((_, j) => j !== i)
    : reactions.map((x, j) => (j === i ? next : x));
}

/** A body as a quote reply, appended to whatever is already drafted. */
export function quoteReply(draft: string, body: string): string {
  const quoted = body
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");

  return draft ? `${draft}\n\n${quoted}\n\n` : `${quoted}\n\n`;
}

/** GitHub's five-segment size bar: how many are green, how many red. */
export function sizeBarSegments(
  additions: number,
  deletions: number,
): { added: number; removed: number } {
  const total = additions + deletions;
  if (total <= 0) {
    return { added: 0, removed: 0 };
  }
  const filled = Math.min(5, Math.max(1, Math.ceil(total / 20)));
  const added = Math.round((additions / total) * filled);

  return { added, removed: filled - added };
}

/** Edit on the description: its author or a maintainer, from a client that controls the host. */
export function offersEdit(
  pr: { viewer_can_edit: boolean },
  hasControl: boolean,
): boolean {
  return pr.viewer_can_edit && hasControl;
}

const BYPASSABLE: VerdictKind[] = [
  "changes_requested",
  "checks_failing",
  "checks_pending",
  "review_required",
];

/** "Bypass rules and merge": a non-draft blocked only by checks or reviews, for a viewer GitHub lets merge as an admin. */
export function offersBypass(
  pr: VerdictInput & { viewer_can_bypass: boolean },
  hasControl: boolean,
): boolean {
  return (
    hasControl &&
    pr.viewer_can_bypass &&
    !pr.is_draft &&
    BYPASSABLE.includes(pullRequestVerdict(pr).kind)
  );
}
