import { type KeyboardEvent, type MouseEvent, useState } from "react";
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ClockIcon,
  CloseIcon,
  MinusIcon,
  StopIcon,
} from "../../icons/Icons";
import styles from "./CiRunCard.module.css";
import { foldCiRows } from "./ciRows";

/** Where a run, job or check stands. */
export type CiStatusKind =
  | "cancelled"
  | "failure"
  | "in_progress"
  | "neutral"
  | "queued"
  | "skipped"
  | "success";

const STATUS_LABELS: Record<CiStatusKind, string> = {
  cancelled: "Cancelled",
  failure: "Failed",
  in_progress: "In progress",
  neutral: "Neutral",
  queued: "Queued",
  skipped: "Skipped",
  success: "Passed",
};

/** A run's, job's or check's status: animated while it runs. */
export function CiStatusIcon({
  status,
  size = "md",
}: {
  status: CiStatusKind;
  /** 14 or 16 points. */
  size?: "md" | "sm";
}) {
  const glyph = size === "sm" ? 8 : 10;
  const content = (() => {
    switch (status) {
      case "success":
        return <CheckIcon size={glyph} />;
      case "failure":
        return <CloseIcon size={glyph} />;
      case "queued":
        return <ClockIcon size={glyph} />;
      case "cancelled":
        return <StopIcon size={glyph} />;
      case "in_progress":
        return <span className={styles.ring} />;
      default:
        return <MinusIcon size={glyph} />;
    }
  })();

  return (
    <span
      aria-label={STATUS_LABELS[status]}
      className={styles.status}
      data-status={status}
      data-size={size}
      role="img"
    >
      {content}
    </span>
  );
}

/** One bar split into a segment per job, each coloured by where it stands, and its count beside it. */
export function CiProgress({
  statuses,
  label,
}: {
  statuses: readonly CiStatusKind[];
  /** "3 of 7 jobs done". */
  label: string;
}) {
  return (
    <div className={styles.progress}>
      <div className={styles.bar}>
        {statuses.length === 0 ? (
          <span className={styles.segment} data-status="queued" />
        ) : (
          statuses.map((s, i) => (
            <span key={i} className={styles.segment} data-status={s} />
          ))
        )}
      </div>
      <span className={styles.progressLabel}>{label}</span>
    </div>
  );
}

export interface CiJobRowData {
  id: string;
  name: string;
  status: CiStatusKind;
  /** "1m 20s", ticking while it runs. */
  duration?: string;
  /** "Build · step 4 of 9", or a check's description. */
  detail?: string;
  /** Opens the job's log or the check's page; the row is inert without it. */
  onOpen?: () => void;
}

function stop(e: KeyboardEvent | MouseEvent) {
  e.stopPropagation();
}

/** A job or check: status icon, name, its current or failing step, and its duration. */
export function CiJobRow({ row }: { row: CiJobRowData }) {
  const { onOpen } = row;

  return (
    <div
      className={styles.row}
      data-interactive={onOpen ? "true" : undefined}
      role={onOpen ? "link" : undefined}
      tabIndex={onOpen ? 0 : undefined}
      onClick={
        onOpen
          ? (e) => {
              stop(e);
              onOpen();
            }
          : undefined
      }
      onKeyDown={
        onOpen
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                stop(e);
                onOpen();
              }
            }
          : undefined
      }
    >
      <CiStatusIcon size="sm" status={row.status} />
      <span className={styles.rowName}>{row.name}</span>
      {row.detail && <span className={styles.rowDetail}>{row.detail}</span>}
      {row.duration && (
        <span className={styles.rowDuration}>{row.duration}</span>
      )}
    </div>
  );
}

export interface CiJobListProps {
  rows: readonly CiJobRowData[];
  /** Rows shown before "N more jobs"; 0 folds them all behind `summary`. */
  shown?: number;
  /** "7 jobs passed": a finished run's one line, which expands its rows. */
  summary?: string;
  /** What "N more" counts: jobs for a run, checks for a pull request. */
  noun?: "check" | "job";
  /** Said when there are no rows yet: "Waiting for a runner". */
  emptyNote?: string;
  /** Starts with every row showing and "Show fewer". */
  defaultExpanded?: boolean;
}

/** A run's job rows, or a pull request's checks: capped, with the rest expanding in place. */
export function CiJobList({
  rows,
  shown = 5,
  summary,
  noun = "job",
  emptyNote,
  defaultExpanded = false,
}: CiJobListProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  if (rows.length === 0) {
    return emptyNote ? <div className={styles.note}>{emptyNote}</div> : null;
  }
  const { visible, hidden, foldable } = foldCiRows(
    rows.length,
    shown,
    expanded,
  );
  const toggle = (e: MouseEvent) => {
    stop(e);
    setExpanded(!expanded);
  };

  return (
    <div className={styles.rows}>
      {rows.slice(0, visible).map((row) => (
        <CiJobRow key={row.id} row={row} />
      ))}
      {hidden > 0 && (
        <button
          className={styles.more}
          type="button"
          onClick={toggle}
          onKeyDown={stop}
        >
          {visible === 0 && summary
            ? summary
            : `${hidden} more ${noun}${hidden === 1 ? "" : "s"}`}
          <ChevronDownIcon size={10} />
        </button>
      )}
      {foldable && (
        <button
          className={styles.more}
          type="button"
          onClick={toggle}
          onKeyDown={stop}
        >
          Show fewer
          <ChevronUpIcon size={10} />
        </button>
      )}
    </div>
  );
}

/** A pull request's live checks, for `ReferencePullRequestCard`'s children: the same bar and rows as a run. */
export function CiChecks({
  progress,
  ...list
}: Omit<CiJobListProps, "noun"> & {
  progress?: { statuses: readonly CiStatusKind[]; label: string };
}) {
  return (
    <div className={styles.checks}>
      {progress && (
        <CiProgress label={progress.label} statuses={progress.statuses} />
      )}
      <CiJobList {...list} noun="check" />
    </div>
  );
}
