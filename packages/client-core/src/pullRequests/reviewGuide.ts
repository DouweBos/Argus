/**
 * A pull request's review guide on the web: each stop's files cut to the hunks
 * it points at, line comments drafted on them, and the drafts posted as one
 * review. The TS twin of ArgusCore's `ReviewGuides` and `PullRequestReviewComments`.
 */

import type {
  RemotePullRequestReviewComment,
  RemoteReviewGuideRange,
  RemoteReviewGuideStop,
} from "@argus/remote-protocol";

/** The parts of a parsed diff file this needs; Peacock's `DiffFile` fits. */
export interface GuideDiffFile {
  newPath: string;
  oldPath: string;
  status: string;
  hunks: { lines: { newNum?: number; oldNum?: number }[] }[];
}

export function guideFilePath(file: GuideDiffFile): string {
  return file.status === "D" ? file.oldPath : file.newPath || file.oldPath;
}

function overlaps(
  hunk: GuideDiffFile["hunks"][number],
  range: RemoteReviewGuideRange,
): boolean {
  const numbers = hunk.lines
    .map((l) => (range.side === "old" ? l.oldNum : l.newNum))
    .filter((n): n is number => n !== undefined);
  if (numbers.length === 0) {
    return false;
  }

  return (
    Math.min(...numbers) <= range.end && range.start <= Math.max(...numbers)
  );
}

/**
 * The stop's files from the guide's patch, each cut to the hunks the stop
 * points at (every hunk when it points at none, as mechanical stops do).
 */
export function stopFiles<F extends GuideDiffFile>(
  files: F[],
  stop: Pick<RemoteReviewGuideStop, "paths" | "ranges">,
): F[] {
  return stop.paths.flatMap((path) => {
    const file = files.find((f) => guideFilePath(f) === path);
    if (!file) {
      return [];
    }
    const ranges = stop.ranges.filter((r) => r.path === path);
    if (ranges.length === 0) {
      return [file];
    }
    const hunks = file.hunks.filter((h) => ranges.some((r) => overlaps(h, r)));

    return [hunks.length > 0 ? { ...file, hunks } : file];
  });
}

/** A line comment waiting to be posted with the review. */
export interface ReviewDraft {
  id: string;
  path: string;
  /** `old` for a removed line, which GitHub puts on the left. */
  side: "new" | "old";
  start: number;
  end: number;
  body: string;
}

/** A draft as GitHub's inline review comment. */
export function reviewCommentWire(
  draft: ReviewDraft,
): RemotePullRequestReviewComment {
  return {
    path: draft.path,
    side: draft.side === "old" ? "LEFT" : "RIGHT",
    line: draft.end,
    ...(draft.end > draft.start ? { start_line: draft.start } : {}),
    body: draft.body,
  };
}

/** The line a diff row is commented on: its new number, or its old one when removed. */
export function draftAnchor(line: {
  type: string;
  newNum?: number;
  oldNum?: number;
}): { side: "new" | "old"; line: number } | null {
  if (line.type === "remove") {
    return line.oldNum === undefined
      ? null
      : { side: "old", line: line.oldNum };
  }
  if (line.type === "add" || line.type === "context") {
    return line.newNum === undefined
      ? null
      : { side: "new", line: line.newNum };
  }

  return null;
}

export type ReviewEvent = "APPROVE" | "COMMENT" | "REQUEST_CHANGES";

export const REVIEW_EVENTS: { value: ReviewEvent; label: string }[] = [
  { value: "COMMENT", label: "Comment" },
  { value: "APPROVE", label: "Approve" },
  { value: "REQUEST_CHANGES", label: "Request changes" },
];

/** GitHub wants a body or a line comment for everything but an approval. */
export function canPostReview(
  event: ReviewEvent,
  drafts: number,
  body: string,
): boolean {
  return event === "APPROVE" || drafts > 0 || body.trim().length > 0;
}

/** "3 comments", "1 file". */
export function countOf(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}
