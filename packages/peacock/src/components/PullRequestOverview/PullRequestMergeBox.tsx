/**
 * The top of a pull request's Overview: the header with its size bar, and the
 * merge box answering "can this merge?". View models in, callbacks out; the
 * verdict itself is worked out by the client (`pullRequestVerdict`).
 */

import type { ReactNode } from "react";
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ClockIcon,
  CloseIcon,
  MergeIcon,
  PencilIcon,
} from "../../icons/Icons";
import { Avatar } from "../Avatar/Avatar";
import { Badge, type BadgeTone } from "../Badge/Badge";
import { Chip } from "../Chip/Chip";
import styles from "./PullRequestMergeBox.module.css";

/** Five squares, GitHub-style: `added` green, then `removed` red, the rest grey. */
export function PullRequestSizeBar({
  added,
  removed,
}: {
  added: number;
  removed: number;
}) {
  return (
    <span className={styles.sizeBar} aria-hidden>
      {[0, 1, 2, 3, 4].map((i) => (
        <span
          key={i}
          className={[
            styles.sizeSegment,
            i < added && styles.segmentAdded,
            i >= added && i < added + removed && styles.segmentRemoved,
          ]
            .filter(Boolean)
            .join(" ")}
        />
      ))}
    </span>
  );
}

export interface PullRequestTitleHeaderProps {
  state: { label: string; tone: BadgeTone };
  title: string;
  author: string | null;
  avatarUrl?: string | null;
  headRef: string;
  baseRef: string;
  /** "3 weeks ago"; null when the code host didn't say. */
  opened?: string | null;
  additions: number;
  deletions: number;
  /** From `sizeBarSegments`. */
  size: { added: number; removed: number };
  /** Open on GitHub, refresh. */
  actions?: ReactNode;
}

/** State badge and title, then one meta line: who, which branches, when, how big. */
export function PullRequestTitleHeader({
  state,
  title,
  author,
  avatarUrl,
  headRef,
  baseRef,
  opened,
  additions,
  deletions,
  size,
  actions,
}: PullRequestTitleHeaderProps) {
  return (
    <header className={styles.header}>
      <div className={styles.titleRow}>
        <Badge tone={state.tone} size="tag">
          {state.label}
        </Badge>
        <h1 className={styles.title}>{title}</h1>
        {actions && <div className={styles.actions}>{actions}</div>}
      </div>
      <div className={styles.meta}>
        <Avatar name={author ?? "?"} src={avatarUrl} size={18} />
        <strong className={styles.author}>{author ?? "Someone"}</strong>
        <Chip mono muted>
          {headRef}
        </Chip>
        <span aria-label="into">→</span>
        <Chip mono muted>
          {baseRef}
        </Chip>
        {opened && <span>opened {opened}</span>}
        <span className={styles.added}>+{additions.toLocaleString()}</span>
        <span className={styles.removed}>−{deletions.toLocaleString()}</span>
        <PullRequestSizeBar added={size.added} removed={size.removed} />
      </div>
    </header>
  );
}

export type PullRequestVerdictKind =
  | "changes_requested"
  | "checks_failing"
  | "checks_pending"
  | "closed"
  | "conflicts"
  | "draft"
  | "merged"
  | "ready"
  | "review_required";

export type PullRequestVerdictTone =
  | "accent"
  | "danger"
  | "merged"
  | "muted"
  | "success"
  | "warning";

function VerdictGlyph({ kind }: { kind: PullRequestVerdictKind }) {
  switch (kind) {
    case "ready":
      return <CheckIcon size={16} />;
    case "merged":
      return <MergeIcon size={16} />;
    case "draft":
      return <PencilIcon size={14} />;
    case "checks_pending":
    case "review_required":
      return <ClockIcon size={16} />;
    default:
      return <CloseIcon size={14} />;
  }
}

export interface PullRequestMergeCell {
  title: string;
  detail: string;
  /** 0–1: draws a bar under the cell (the Checks cell). */
  progress?: number | null;
  progressTone?: "danger" | "success" | "warning";
  /** Set on a cell that unfolds in place (Checks): its chevron turns down while true. */
  expanded?: boolean;
  onOpen: () => void;
}

export interface PullRequestMergeBoxProps {
  verdict: {
    kind: PullRequestVerdictKind;
    tone: PullRequestVerdictTone;
    headline: string;
    reason: string;
  };
  /** The primary action on the verdict's trailing edge; absent without control. */
  action?: ReactNode;
  /** Beside the primary action: "Bypass rules and merge" when the viewer may. */
  secondaryAction?: ReactNode;
  /** Checks, Reviews, Comments. */
  cells: PullRequestMergeCell[];
  /** What an expanded cell unfolds, under the cells: the grouped checks. */
  unfolded?: ReactNode;
  /**
   * Narrow: the action drops under the headline and the cells stack. Inside
   * `PullRequestOverviewLayout` this follows the layout's width on its own.
   */
  compact?: boolean;
}

/** One card: the verdict with its primary action, then the cells. */
export function PullRequestMergeBox({
  verdict,
  action,
  secondaryAction,
  cells,
  unfolded,
  compact = false,
}: PullRequestMergeBoxProps) {
  return (
    <section
      className={`${styles.box} ${compact ? styles.compact : ""}`}
      aria-label="Merge status"
    >
      <div className={styles.verdict}>
        <span className={`${styles.glyph} ${styles[`tone_${verdict.tone}`]}`}>
          <VerdictGlyph kind={verdict.kind} />
        </span>
        <div className={styles.verdictText}>
          <strong className={styles.headline}>{verdict.headline}</strong>
          <span className={styles.reason}>{verdict.reason}</span>
        </div>
        {(action || secondaryAction) && (
          <div className={styles.verdictAction}>
            {secondaryAction}
            {action}
          </div>
        )}
      </div>
      <div className={styles.cells}>
        {cells.map((cell) => (
          <button
            key={cell.title}
            type="button"
            className={styles.cell}
            onClick={cell.onOpen}
            aria-label={`${cell.title}: ${cell.detail}`}
            aria-expanded={cell.expanded}
          >
            <span className={styles.cellHead}>
              <strong>{cell.title}</strong>
              <span className={styles.cellDetail}>{cell.detail}</span>
              {cell.expanded ? (
                <ChevronDownIcon size={10} />
              ) : (
                <ChevronRightIcon size={10} />
              )}
            </span>
            {cell.progress != null && (
              <span className={styles.track}>
                <span
                  className={`${styles.fill} ${styles[`fill_${cell.progressTone ?? "success"}`]}`}
                  style={{ width: `${Math.round(cell.progress * 100)}%` }}
                />
              </span>
            )}
          </button>
        ))}
      </div>
      {unfolded && <div className={styles.unfolded}>{unfolded}</div>}
    </section>
  );
}
