/**
 * The Overview's layout and its side column: activity, people, labels, linked
 * issues, the stack, the branch and the lifecycle actions. An empty section
 * keeps its title and says "None", so the layout holds still between PRs.
 */

import type { ReactNode } from "react";
import {
  ChatIcon,
  CheckIcon,
  CloseIcon,
  MinusIcon,
  PlusIcon,
} from "../../icons/Icons";
import { Avatar } from "../Avatar/Avatar";
import styles from "./PullRequestSidebar.module.css";

/**
 * Two columns from 900px of its own width (main up to 760px, sidebar 260px),
 * one below. Put `PullRequestNarrowOnly` chips in `main` for the narrow case.
 */
export function PullRequestOverviewLayout({
  main,
  sidebar,
}: {
  main: ReactNode;
  sidebar: ReactNode;
}) {
  return (
    <div className={styles.container}>
      <div className={styles.layout}>
        <div className={styles.main}>{main}</div>
        <aside className={styles.sidebar} aria-label="Details">
          {sidebar}
        </aside>
      </div>
    </div>
  );
}

/** Shown only while the layout is one column. */
export function PullRequestNarrowOnly({ children }: { children: ReactNode }) {
  return <div className={styles.narrowOnly}>{children}</div>;
}

export function PullRequestSidebarSection({
  title,
  empty = false,
  children,
}: {
  title: string;
  empty?: boolean;
  children?: ReactNode;
}) {
  return (
    <section className={styles.section}>
      <h3 className={styles.sectionTitle}>{title}</h3>
      {empty ? <span className={styles.none}>None</span> : children}
    </section>
  );
}

/** A reviewer's verdict as a mark, or "requested" while they owe one. */
export function PullRequestReviewerMark({ state }: { state: string }) {
  switch (state) {
    case "APPROVED":
      return (
        <span
          className={styles.approved}
          role="img"
          aria-label="Approved"
          title="Approved"
        >
          <CheckIcon size={12} />
        </span>
      );
    case "CHANGES_REQUESTED":
      return (
        <span
          className={styles.changes}
          role="img"
          aria-label="Changes requested"
          title="Changes requested"
        >
          <PlusIcon size={10} />
          <MinusIcon size={10} />
        </span>
      );
    case "COMMENTED":
      return (
        <span
          className={styles.muted}
          role="img"
          aria-label="Commented"
          title="Commented"
        >
          <ChatIcon size={12} />
        </span>
      );
    case "DISMISSED":
      return (
        <span
          className={styles.muted}
          role="img"
          aria-label="Dismissed"
          title="Dismissed"
        >
          <CloseIcon size={10} />
        </span>
      );
    default:
      return <span className={styles.none}>requested</span>;
  }
}

export function PullRequestPersonRow({
  login,
  avatarUrl,
  trailing,
}: {
  login: string;
  avatarUrl?: string | null;
  trailing?: ReactNode;
}) {
  return (
    <div className={styles.row}>
      <Avatar name={login} src={avatarUrl} size={18} />
      <span className={styles.rowText}>{login}</span>
      {trailing}
    </div>
  );
}

/** A linked issue or stacked PR: its icon, `#42` and title; opens it. */
export function PullRequestLinkRow({
  icon,
  label,
  title,
  onOpen,
}: {
  icon: ReactNode;
  label: string;
  title?: string | null;
  onOpen: () => void;
}) {
  return (
    <button type="button" className={styles.link} onClick={onOpen}>
      <span className={styles.linkIcon}>{icon}</span>
      <strong>{label}</strong>
      {title && <span className={styles.linkTitle}>{title}</span>}
    </button>
  );
}

/** Avatars in a wrapping row, each titled with its login. */
export function PullRequestAvatarStack({
  people,
}: {
  people: { login: string; avatarUrl?: string | null }[];
}) {
  return (
    <div className={styles.avatars}>
      {people.map((p) => (
        <span key={p.login} title={p.login}>
          <Avatar name={p.login} src={p.avatarUrl} size={22} />
        </span>
      ))}
    </div>
  );
}

/** The sidebar's foot: Mark ready for review, Close pull request (danger). */
export function PullRequestLifecycleActions({
  onMarkReady,
  closeLabel,
  onClose,
}: {
  onMarkReady?: () => void;
  closeLabel: string;
  onClose?: () => void;
}) {
  if (!onMarkReady && !onClose) {
    return null;
  }

  return (
    <div className={styles.lifecycle}>
      {onMarkReady && (
        <button type="button" className={styles.action} onClick={onMarkReady}>
          Mark ready for review
        </button>
      )}
      {onClose && (
        <button
          type="button"
          className={`${styles.action} ${styles.danger}`}
          onClick={onClose}
        >
          {closeLabel}
        </button>
      )}
    </div>
  );
}

/** Wrapping chips: the sidebar folded under the merge box in a narrow window. */
export function PullRequestChipRow({ children }: { children: ReactNode }) {
  return <div className={styles.chips}>{children}</div>;
}
