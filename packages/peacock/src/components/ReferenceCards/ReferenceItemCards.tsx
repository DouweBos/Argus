import type { AgentStatus } from "../../lib/agentStatus";
import type { KeyboardEvent, ReactNode } from "react";
import { AgentRow } from "../AgentRow/AgentRow";
import { Badge, type BadgeTone } from "../Badge/Badge";
import {
  PullRequestState,
  type PullRequestStateKind,
} from "../PullRequestState/PullRequestState";
import styles from "./ReferenceCards.module.css";

function openOnKey(onOpen: () => void) {
  return (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onOpen();
    }
  };
}

export interface ReferenceAgentCardProps {
  name: ReactNode;
  status: AgentStatus;
  /** What it was asked, first line. */
  task?: ReactNode;
  /** The session it runs in. */
  session?: ReactNode;
  /** Its last activity or what it waits on: "2m ago", "needs approval". */
  meta?: ReactNode;
  onOpen: () => void;
}

/** An agent a message links: status dot, name, task, and where it runs. */
export function ReferenceAgentCard({
  name,
  status,
  task,
  session,
  meta,
  onOpen,
}: ReferenceAgentCardProps) {
  return (
    <AgentRow
      className={styles.framed}
      meta={meta}
      name={name}
      project={session}
      role="link"
      status={status}
      tabIndex={0}
      tool={task}
      onClick={onOpen}
      onKeyDown={openOnKey(onOpen)}
    />
  );
}

export interface ReferencePullRequestCardProps {
  number: number;
  title: string;
  state: PullRequestStateKind;
  /** "All checks have passed", "2 checks failing". */
  checks?: { label: string; tone: BadgeTone } | null;
  /** "Approved", "Changes requested". */
  review?: { label: string; tone: BadgeTone } | null;
  /** Its live checks while pending or failing: a `CiProgress` and `CiJobList`. */
  children?: ReactNode;
  onOpen: () => void;
}

const STATE_LABELS: Record<PullRequestStateKind, string> = {
  closed: "Closed",
  draft: "Draft",
  merged: "Merged",
  open: "Open",
};

const STATE_TONES: Record<PullRequestStateKind, BadgeTone> = {
  closed: "prClosed",
  draft: "prDraft",
  merged: "prMerged",
  open: "prOpen",
};

/** A pull request a message links: number and title, where it stands, its checks and review. */
export function ReferencePullRequestCard({
  number,
  title,
  state,
  checks,
  review,
  children,
  onOpen,
}: ReferencePullRequestCardProps) {
  return (
    <div
      className={`${styles.framed} ${styles.pr}`}
      role="link"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={openOnKey(onOpen)}
    >
      <PullRequestState number={number} size={14} state={state} />
      <div className={styles.prBody}>
        <span className={styles.prTitle}>
          <span className={styles.prNumber}>{`#${number}`}</span>
          {title}
        </span>
        <span className={styles.prMeta}>
          <Badge tone={STATE_TONES[state]}>{STATE_LABELS[state]}</Badge>
          {checks && <Badge tone={checks.tone}>{checks.label}</Badge>}
          {review && <Badge tone={review.tone}>{review.label}</Badge>}
        </span>
        {children}
      </div>
    </div>
  );
}
