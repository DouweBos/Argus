/** What a live Actions run card and a pull request's checks show and when they read again (spec/components/actions-run-card.md). */

import type {
  CiCardRow,
  CiChecksCard,
  CiRun,
  CiRunCard,
  CiStatus,
} from "@argus/remote-protocol";

/** How often an active card reads again while on screen. */
export const CI_CARD_POLL_MS = 10_000;

/** Job rows shown before the rest fold into "N more jobs". */
export const CI_CARD_ROWS_SHOWN = 5;

export function isCiActive(status: CiStatus): boolean {
  return status === "queued" || status === "in_progress";
}

/** A run card keeps reading while its run or any job is queued or running. */
export function isRunCardActive(card: CiRunCard): boolean {
  if (card.unavailable === "no_gh" || card.unavailable === "not_found") {
    return false;
  }
  if (!card.run) {
    return card.unavailable === "rate_limited";
  }

  return (
    isCiActive(card.run.status) || card.rows.some((r) => isCiActive(r.status))
  );
}

/** A pull request's checks keep reading while any check is pending. */
export function isChecksCardActive(card: CiChecksCard): boolean {
  if (card.unavailable === "no_gh" || card.unavailable === "not_found") {
    return false;
  }

  return card.rows.some((r) => isCiActive(r.status));
}

/**
 * Whether a card reads now: always its first read once on screen, then only
 * while active, on screen and with the page in front.
 */
export function shouldReadCiCard(opts: {
  read: boolean;
  active: boolean;
  onScreen: boolean;
  pageVisible: boolean;
}): boolean {
  if (!opts.onScreen || !opts.pageVisible) {
    return false;
  }

  return !opts.read || opts.active;
}

/** `12s`, `4m 05s`, `1h 02m`. */
export function formatCiElapsed(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  if (sec < 60) {
    return `${sec}s`;
  }
  const min = Math.floor(sec / 60);
  if (min < 60) {
    return `${min}m ${String(sec % 60).padStart(2, "0")}s`;
  }

  return `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, "0")}m`;
}

function time(iso: string | null): number | null {
  if (!iso) {
    return null;
  }
  const t = Date.parse(iso);

  return Number.isNaN(t) ? null : t;
}

/** The header's trailing time: "Queued 2m" while waiting, ticking while running, the total once done. */
export function ciRunElapsed(run: CiRun, now: number): string {
  if (run.status === "queued") {
    const since = time(run.createdAt) ?? now;
    const min = Math.max(0, Math.floor((now - since) / 60_000));

    return min < 1 ? "Queued" : `Queued ${min}m`;
  }
  const start = time(run.startedAt) ?? time(run.createdAt) ?? now;
  const end = isCiActive(run.status) ? now : (time(run.updatedAt) ?? now);

  return formatCiElapsed(end - start);
}

/** A row's duration, ticking while it runs; none before it starts. */
export function ciRowDuration(row: CiCardRow, now: number): string | undefined {
  const start = time(row.startedAt);
  if (start === null) {
    return undefined;
  }

  return formatCiElapsed((time(row.completedAt) ?? now) - start);
}

/** "Build · step 4 of 9" for a running or failed job; a check's own description otherwise. */
export function ciRowDetail(row: CiCardRow): string | undefined {
  if (row.step) {
    return `${row.step.name} · step ${row.step.number} of ${row.step.count}`;
  }

  return row.description ?? undefined;
}

/** "3 of 7 jobs done". */
export function ciProgressLabel(
  rows: readonly CiCardRow[],
  noun: "check" | "job" = "job",
): string {
  const done = rows.filter((r) => !isCiActive(r.status)).length;

  return `${done} of ${rows.length} ${noun}${rows.length === 1 ? "" : "s"} done`;
}

/** The subtitle's second half: branch, event and a rerun's attempt. */
export function ciRunContext(run: CiRun): string {
  return [
    run.branch,
    run.event,
    run.attempt > 1 ? `attempt ${run.attempt}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

export interface CiRowsFold {
  /** Rows shown before "N more jobs". */
  shown: number;
  /** Set when every row folds behind one line: "7 jobs passed". */
  summary?: string;
}

/**
 * How a card's rows fold: a passed, skipped or neutral run hides them all
 * behind its summary, a failed one shows its failed jobs first, anything else
 * shows up to five.
 */
export function ciRowsFold(
  status: CiStatus,
  rows: readonly CiCardRow[],
  noun: "check" | "job" = "job",
): CiRowsFold {
  const plural = (n: number) => `${n} ${noun}${n === 1 ? "" : "s"}`;
  if (status === "success") {
    return { shown: 0, summary: `${plural(rows.length)} passed` };
  }
  if (status === "skipped" || status === "neutral") {
    return { shown: 0, summary: plural(rows.length) };
  }
  if (status === "failure") {
    const failed = rows.filter((r) => r.status === "failure").length;

    return { shown: Math.min(CI_CARD_ROWS_SHOWN, Math.max(1, failed)) };
  }

  return { shown: CI_CARD_ROWS_SHOWN };
}

/** Where a run opens on GitHub: the run's own url, or one made from its repository. */
export function ciRunGitHubUrl(
  repo: string | null,
  runId: number,
  run?: CiRun | null,
): string | null {
  if (run?.url) {
    return run.url;
  }

  return repo ? `https://github.com/${repo}/actions/runs/${runId}` : null;
}

/** "Updated 3m ago": a card whose last read failed, showing what came before. */
export function ciUpdatedLabel(readAt: number, now: number): string {
  const min = Math.floor(Math.max(0, now - readAt) / 60_000);
  if (min < 1) {
    return "Updated just now";
  }

  return min < 60
    ? `Updated ${min}m ago`
    : `Updated ${Math.floor(min / 60)}h ago`;
}

/** Why a card's last read failed: a transient error, GitHub's rate limit, or a scoped grant that can't read Actions. */
export type CiReadFailure = "denied" | "error" | "rate_limited";

/** A scoped grant's refusal: the gateway's `capability_denied`. */
export function isCapabilityDenied(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "capability_denied"
  );
}

/**
 * What a card shows: nothing for a scoped grant (the pill stays), the card
 * once a read lands, "Can't read this run right now" while rate-limited
 * before any read, and a placeholder until then.
 */
export function ciCardPhase(
  hasCard: boolean,
  failure: CiReadFailure | null,
): "card" | "hidden" | "loading" | "retrying" {
  if (failure === "denied") {
    return "hidden";
  }
  if (hasCard) {
    return "card";
  }

  return failure === "rate_limited" ? "retrying" : "loading";
}

/** How a pull request's checks fold: failing first, pending with the bar, none once all pass. */
export function ciChecksFold(rows: readonly CiCardRow[]): CiRowsFold | null {
  if (rows.some((r) => r.status === "failure")) {
    return ciRowsFold("failure", rows, "check");
  }

  return rows.some((r) => isCiActive(r.status))
    ? ciRowsFold("in_progress", rows, "check")
    : null;
}
