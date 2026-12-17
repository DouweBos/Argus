/** A pull request's checks grouped as GitHub's merge box groups them (spec/composites/pull-request-detail.md). */

import type {
  CiCardRow,
  CiStatus,
  PullRequestCheck,
} from "@argus/remote-protocol";

export type PrCheckGroupKind = "failing" | "in_progress" | "passed" | "skipped";

export interface PrCheckGroup {
  kind: PrCheckGroupKind;
  /** "2 failing checks". */
  label: string;
  rows: CiCardRow[];
  /** Failing and in-progress groups start open, the rest folded. */
  startsOpen: boolean;
}

const KINDS: readonly PrCheckGroupKind[] = [
  "failing",
  "in_progress",
  "skipped",
  "passed",
];

const NOUNS: Record<PrCheckGroupKind, string> = {
  failing: "failing",
  in_progress: "in progress",
  skipped: "skipped",
  passed: "successful",
};

export function prCheckGroupOf(status: CiStatus): PrCheckGroupKind {
  switch (status) {
    case "failure":
    case "cancelled":
      return "failing";
    case "queued":
    case "in_progress":
      return "in_progress";
    case "skipped":
    case "neutral":
      return "skipped";
    case "success":
      return "passed";
  }
}

export function prCheckGroupLabel(
  kind: PrCheckGroupKind,
  count: number,
): string {
  return `${count} ${NOUNS[kind]} check${count === 1 ? "" : "s"}`;
}

/** The groups that have checks, failing first; the host's order holds within each. */
export function prCheckGroups(rows: readonly CiCardRow[]): PrCheckGroup[] {
  return KINDS.flatMap((kind) => {
    const inGroup = rows.filter((r) => prCheckGroupOf(r.status) === kind);
    if (inGroup.length === 0) {
      return [];
    }

    return [
      {
        kind,
        label: prCheckGroupLabel(kind, inGroup.length),
        rows: inGroup,
        startsOpen: kind === "failing" || kind === "in_progress",
      },
    ];
  });
}

/** `Workflow / Job (event)`, or a check's own name outside Actions. */
export function prCheckTitle(row: CiCardRow): string {
  const name = row.workflow ? `${row.workflow} / ${row.name}` : row.name;

  return row.event ? `${name} (${row.event})` : name;
}

/** Branch protection names the checks it requires. */
export function prCheckRequired(
  row: CiCardRow,
  required: ReadonlySet<string>,
): boolean {
  return required.has(row.name);
}

export function requiredCheckNames(
  checks: readonly PullRequestCheck[],
): Set<string> {
  return new Set(checks.filter((c) => c.isRequired).map((c) => c.name));
}

function time(iso: string | null): number | null {
  if (!iso) {
    return null;
  }
  const t = Date.parse(iso);

  return Number.isNaN(t) ? null : t;
}

/** "7 minutes ago", coarse as GitHub's. */
export function prCheckAgo(ms: number): string {
  const min = Math.floor(Math.max(0, ms) / 60_000);
  if (min < 1) {
    return "just now";
  }
  const unit = (n: number, word: string) =>
    `${n} ${word}${n === 1 ? "" : "s"} ago`;
  if (min < 60) {
    return unit(min, "minute");
  }
  const hours = Math.floor(min / 60);

  return hours < 24 ? unit(hours, "hour") : unit(Math.floor(hours / 24), "day");
}

/** `47s`, `2m`, `1h 12m`. */
export function prCheckDuration(ms: number): string {
  const sec = Math.round(Math.max(0, ms) / 1000);
  if (sec < 60) {
    return `${sec}s`;
  }
  if (sec < 3600) {
    return `${Math.floor(sec / 60)}m`;
  }
  const min = Math.floor((sec % 3600) / 60);

  return min === 0
    ? `${Math.floor(sec / 3600)}h`
    : `${Math.floor(sec / 3600)}h ${min}m`;
}

/** "Started 7 minutes ago", "Failing after 2m", with a check's own description after a dash. */
export function prCheckDetail(row: CiCardRow, now: number): string {
  const started = time(row.startedAt);
  const completed = time(row.completedAt);
  const took =
    started !== null && completed !== null
      ? prCheckDuration(completed - started)
      : null;
  const ago = (t: number | null) => (t === null ? null : prCheckAgo(now - t));
  const phrase = (() => {
    switch (row.status) {
      case "queued":
        return "Queued";
      case "in_progress":
        return started === null ? "In progress" : `Started ${ago(started)}`;
      case "success":
        return took ? `Successful in ${took}` : "Successful";
      case "failure":
        return took ? `Failing after ${took}` : "Failing";
      case "cancelled":
        return took ? `Cancelled after ${took}` : "Cancelled";
      case "skipped":
        return completed === null ? "Skipped" : `Skipped ${ago(completed)}`;
      case "neutral":
        return completed === null ? "Neutral" : `Completed ${ago(completed)}`;
    }
  })();

  return row.description ? `${phrase} — ${row.description}` : phrase;
}

export type PrCheckTarget =
  | { kind: "run"; runId: number; jobId: number | null }
  | { kind: "web"; url: string };

/** An Actions job opens its run; any other check its details page; nil when it has neither. */
export function prCheckTarget(row: CiCardRow): PrCheckTarget | null {
  if (row.runId !== null) {
    return { kind: "run", runId: row.runId, jobId: row.jobId };
  }

  return row.url && /^https?:\/\//i.test(row.url)
    ? { kind: "web", url: row.url }
    : null;
}

function checkStatus(check: PullRequestCheck): CiStatus {
  switch (check.conclusion) {
    case "success":
      return "success";
    case "skipped":
      return "skipped";
    case "neutral":
      return "neutral";
    case "cancelled":
    case "stale":
      return "cancelled";
    case "failure":
    case "timed_out":
    case "startup_failure":
    case "action_required":
      return "failure";
    case null:
      return check.status === "in_progress" ? "in_progress" : "queued";
  }
}

/** The pull request's own checks as rows, until the live read lands or where it can't (GitLab). */
export function prCheckRowsOf(
  checks: readonly PullRequestCheck[],
): CiCardRow[] {
  return checks.map((c, i) => {
    const job = /\/actions\/runs\/(\d+)\/job\/(\d+)/.exec(c.detailsUrl ?? "");

    return {
      id: `pr:${i}:${c.name}`,
      name: c.name,
      status: checkStatus(c),
      startedAt: null,
      completedAt: null,
      step: null,
      runId: job ? Number(job[1]) : null,
      jobId: job ? Number(job[2]) : null,
      url: c.detailsUrl,
      description: c.description,
      workflow: null,
      event: null,
    };
  });
}
