/**
 * A live GitHub Actions run card (spec/components/actions-run-card.md): the
 * run's status, workflow and number, elapsed time, title and branch, progress
 * and job rows. A pure renderer: the client reads the run and formats times.
 */

import type { KeyboardEvent } from "react";
import { ActionsIcon } from "../../icons/Icons";
import { Button } from "../Button/Button";
import {
  CiJobList,
  type CiJobRowData,
  CiProgress,
  CiStatusIcon,
  type CiStatusKind,
} from "./CiJobList";
import styles from "./CiRunCard.module.css";

export interface CiRunCardProps {
  status: CiStatusKind;
  /** The workflow's name: "CI". */
  workflow: string;
  /** The workflow's own run counter, shown as `#812`. */
  number: number;
  /** "4m 05s", "Queued 2m". */
  elapsed: string;
  /** "Updated 3m ago" when the last read failed and this is what came before. */
  stale?: string;
  /** The commit message or pull request title. */
  title: string;
  /** "main · push · attempt 2". */
  context?: string;
  /** While queued or running: one segment per job and "3 of 7 jobs done". */
  progress?: { statuses: readonly CiStatusKind[]; label: string };
  rows: readonly CiJobRowData[];
  /** Rows shown before "N more jobs"; 0 folds them behind `summary`. */
  shown?: number;
  /** "7 jobs passed". */
  summary?: string;
  /** "Waiting for a runner" while GitHub lists no jobs yet. */
  emptyNote?: string;
  /** Starts with every job showing and "Show fewer". */
  defaultExpanded?: boolean;
  onOpen: () => void;
}

export function CiRunCard({
  status,
  workflow,
  number,
  elapsed,
  stale,
  title,
  context,
  progress,
  rows,
  shown,
  summary,
  emptyNote,
  defaultExpanded,
  onOpen,
}: CiRunCardProps) {
  return (
    <div
      className={styles.card}
      role="link"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e: KeyboardEvent) => {
        if (e.target === e.currentTarget && e.key === "Enter") {
          e.preventDefault();
          onOpen();
        }
      }}
    >
      <div className={styles.header}>
        <CiStatusIcon status={status} />
        <span className={styles.workflow}>{workflow}</span>
        <span className={styles.number}>{`#${number}`}</span>
        <span className={styles.trailing}>
          {stale && <span className={styles.stale}>{stale}</span>}
          <span className={styles.elapsed}>{elapsed}</span>
        </span>
      </div>
      <div className={styles.subtitle}>
        <span className={styles.title}>{title}</span>
        {context && <span className={styles.context}>{context}</span>}
      </div>
      {progress && (
        <CiProgress label={progress.label} statuses={progress.statuses} />
      )}
      <CiJobList
        defaultExpanded={defaultExpanded}
        emptyNote={emptyNote}
        rows={rows}
        shown={shown}
        summary={summary}
      />
    </div>
  );
}

export interface CiUnavailableRowProps {
  /** The link's own text. */
  label: string;
  /** "Sign in to gh to follow this run", "Can't read this run". */
  note: string;
  /** Not found reads muted; signed out keeps the run's own icon. */
  muted?: boolean;
  /** Opens the run on GitHub; no button without it. */
  onOpen?: () => void;
}

/** A run the card can't read: one compact row, and Open on GitHub. */
export function CiUnavailableRow({
  label,
  note,
  muted,
  onOpen,
}: CiUnavailableRowProps) {
  return (
    <div className={styles.unavailable} data-muted={muted ? "true" : undefined}>
      <ActionsIcon className={styles.unavailableIcon} size={12} />
      <span className={styles.unavailableLabel}>{label}</span>
      <span className={styles.unavailableNote}>{note}</span>
      {onOpen && (
        <Button size="sm" variant="ghost" onClick={onOpen}>
          Open on GitHub
        </Button>
      )}
    </div>
  );
}
