import type { DragEvent, KeyboardEvent, MouseEvent, ReactNode } from "react";
import {
  BellOffIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  PauseIcon,
  PlusIcon,
} from "../../icons/Icons";
import { StatusDot, type StatusTone } from "../Badge/Badge";
import { FlatIconButton } from "../FlatIconButton/FlatIconButton";
import { ProjectBadge } from "../ProjectBadge/ProjectBadge";
import {
  SessionStatusIcon,
  type SessionWorkflowStatus,
} from "../SessionStatusIcon/SessionStatusIcon";
import styles from "./AppSidebar.module.css";

/** Enter and Space activate a row that holds buttons of its own. */
function activateOnKey(action?: () => void) {
  return (e: KeyboardEvent) => {
    if (action && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      action();
    }
  };
}

function MutedMark() {
  return (
    <span
      aria-label="Notifications muted"
      className={styles.mutedIcon}
      role="img"
      title="Notifications muted"
    >
      <BellOffIcon size={11} />
    </span>
  );
}

export interface AppSidebarProjectHeaderProps {
  name: string;
  /** The repo root: colours the badge, and the tooltip. */
  projectKey: string;
  /** The project's own icon, drawn in place of its initials. */
  iconSrc?: string | null;
  /** The root checkout's branch, right-aligned. */
  branch?: string;
  ahead?: number;
  behind?: number;
  /** A dot beside the branch while the root checkout's agents work. */
  status?: StatusTone;
  busy?: boolean;
  /** The root checkout is the session on screen. */
  selected?: boolean;
  /** Its drive is unplugged or the checkout errored. */
  unavailable?: boolean;
  /** Sessions are folded away; null when it has none to fold. */
  collapsed?: boolean | null;
  onToggleCollapsed?: () => void;
  onNewSession?: () => void;
  onClick?: () => void;
  /** Its notifications are muted: a bell-slash after the name. */
  muted?: boolean;
  /** Extra marks after the name (host, drive). */
  marks?: ReactNode;
  /** Right-click: the caller opens its menu at the pointer. */
  onContextMenu?: (event: MouseEvent<HTMLDivElement>) => void;
  /** Makes the header draggable, e.g. into a sidebar folder. */
  onDragStart?: (event: DragEvent<HTMLDivElement>) => void;
  onDragEnd?: (event: DragEvent<HTMLDivElement>) => void;
  /** It's the project being dragged: dimmed in place. */
  dragging?: boolean;
}

/**
 * A project in the sidebar: badge, name, sync counts, and its root checkout's
 * branch. On hover the badge becomes the fold chevron and the branch a `+`.
 */
export function AppSidebarProjectHeader({
  name,
  projectKey,
  iconSrc,
  branch,
  ahead = 0,
  behind = 0,
  status,
  busy,
  selected,
  unavailable,
  collapsed,
  onToggleCollapsed,
  onNewSession,
  onClick,
  muted,
  marks,
  onContextMenu,
  onDragStart,
  onDragEnd,
  dragging,
}: AppSidebarProjectHeaderProps) {
  const foldable = collapsed != null && onToggleCollapsed;

  return (
    <div
      aria-current={selected ? "page" : undefined}
      className={[styles.row, styles.projectHeader].join(" ")}
      data-dragging={dragging || undefined}
      data-selected={selected || undefined}
      data-unavailable={unavailable || undefined}
      draggable={onDragStart ? true : undefined}
      role="button"
      tabIndex={0}
      title={projectKey}
      onClick={onClick}
      onContextMenu={onContextMenu}
      onDragEnd={onDragEnd}
      onDragStart={onDragStart}
      onKeyDown={activateOnKey(onClick)}
    >
      <span className={styles.lead}>
        <ProjectBadge
          className={foldable ? styles.badgeFoldable : undefined}
          iconSrc={iconSrc}
          name={name}
          projectKey={projectKey}
        />
        {foldable && (
          <button
            aria-label={collapsed ? `Expand ${name}` : `Collapse ${name}`}
            className={styles.fold}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleCollapsed();
            }}
          >
            {collapsed ? (
              <ChevronRightIcon size={10} />
            ) : (
              <ChevronDownIcon size={10} />
            )}
          </button>
        )}
      </span>
      <span className={styles.projectName}>{name}</span>
      {muted && <MutedMark />}
      {marks}
      {(ahead > 0 || behind > 0) && (
        <span className={styles.sync}>
          {behind > 0 && <span className={styles.behind}>↓{behind}</span>}
          {ahead > 0 && <span>↑{ahead}</span>}
        </span>
      )}
      <span className={styles.spacer} />
      {branch && (
        <span
          className={styles.branch}
          data-hover-hide={onNewSession ? "" : undefined}
        >
          {status && <StatusDot pulse={busy} tone={status} />}
          <span className={styles.branchName}>{branch}</span>
        </span>
      )}
      {onNewSession && (
        <FlatIconButton
          className={styles.hoverAction}
          icon={<PlusIcon size={11} />}
          label={`New session in ${name}`}
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            onNewSession();
          }}
        />
      )}
    </div>
  );
}

export interface AppSidebarSessionRowProps {
  title: string;
  /** A line under the title: the branch when the title doesn't say it, or its status note. */
  subtitle?: string;
  /** Its set workflow status, a small circle before the age. */
  workflowStatus?: SessionWorkflowStatus;
  status?: StatusTone;
  busy?: boolean;
  /** "now", "5m", "3d": how long since anything happened. */
  age?: string;
  selected?: boolean;
  unavailable?: boolean;
  /** Its folder was removed until it's resumed: dimmed, but still opens and takes its menu. */
  paused?: boolean;
  /** A trailing note instead of the age, e.g. "Waiting" or "Setting up". */
  note?: string;
  /** Its notifications are muted: a bell-slash before the age. */
  muted?: boolean;
  onClick?: () => void;
  /** Right-click: the caller opens its menu at the pointer. */
  onContextMenu?: (event: MouseEvent<HTMLButtonElement>) => void;
  tooltip?: string;
}

/** A session under its project: a status dot, its title, and how old it is. */
export function AppSidebarSessionRow({
  title,
  subtitle,
  status,
  busy,
  age,
  selected,
  unavailable,
  paused,
  note,
  muted,
  workflowStatus,
  onClick,
  onContextMenu,
  tooltip,
}: AppSidebarSessionRowProps) {
  return (
    <button
      aria-current={selected ? "page" : undefined}
      className={[styles.row, styles.sessionRow].join(" ")}
      data-paused={paused || undefined}
      data-selected={selected || undefined}
      data-unavailable={unavailable || undefined}
      disabled={unavailable}
      title={tooltip ?? title}
      type="button"
      onClick={onClick}
      onContextMenu={onContextMenu}
    >
      <span className={styles.lead}>
        {status && <StatusDot pulse={busy} tone={status} />}
        {!status && paused && (
          <PauseIcon className={styles.pausedIcon} size={10} />
        )}
        {!status && !paused && <span className={styles.idleDot} />}
      </span>
      <span className={styles.sessionText}>
        <span className={styles.sessionTitle}>{title}</span>
        {subtitle && <span className={styles.sessionSubtitle}>{subtitle}</span>}
      </span>
      {muted && <MutedMark />}
      {workflowStatus && <SessionStatusIcon status={workflowStatus} />}
      {(note ?? age) && <span className={styles.age}>{note ?? age}</span>}
    </button>
  );
}
