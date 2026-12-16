import type { ContextMenuItem } from "../ContextMenu/ContextMenu";
import {
  extendedEnd,
  FOLLOW_EXTENSIONS,
  type FollowRow,
  type SignalFollowKind,
} from "@argus/client-core";
import type { ComponentType } from "react";
import {
  ChatIcon,
  HashIcon,
  type IconProps,
  LinearIcon,
  PullRequestIcon,
  WarningIcon,
} from "../../icons/Icons";
import { OverflowMenu } from "../OverflowMenu/OverflowMenu";
import styles from "./FollowingList.module.css";

const KIND_ICONS: Record<SignalFollowKind, ComponentType<IconProps>> = {
  slack_thread: ChatIcon,
  slack_channel: HashIcon,
  pull_request: PullRequestIcon,
  linear_issue: LinearIcon,
  linear_project: LinearIcon,
};

const KIND_NAMES: Record<SignalFollowKind, string> = {
  slack_thread: "Slack thread",
  slack_channel: "Slack channel",
  pull_request: "Pull request",
  linear_issue: "Linear issue",
  linear_project: "Linear project",
};

export interface FollowingRowActions {
  onOpen: (id: string) => void;
  onExtend: (id: string, endsAt: number | null) => void;
  onRemove: (id: string) => void;
  /** One run looking back over the item and what was derived from it; absent hides Catch up. */
  onCatchUp?: (id: string) => void;
}

/** One followed item: source icon, title, why and until when, and its menu. */
export function FollowingRow({
  actions,
  ended = false,
  now,
  row,
}: {
  /** Absent on a client that may only look: no menu. */
  actions?: FollowingRowActions;
  ended?: boolean;
  now: number;
  row: FollowRow;
}) {
  const { follow } = row;
  const Icon = KIND_ICONS[follow.kind];
  const derived = row.depth === 1;

  const open: ContextMenuItem = {
    label: "Open",
    onClick: () => actions?.onOpen(follow.id),
  };
  const extend: ContextMenuItem = {
    label: "Extend",
    children: FOLLOW_EXTENSIONS.map((option) => ({
      label: option.label,
      onClick: () =>
        actions?.onExtend(follow.id, extendedEnd(follow, option.id, now)),
    })),
  };
  const stop: ContextMenuItem = {
    label: "Stop following",
    danger: true,
    onClick: () => actions?.onRemove(follow.id),
  };
  const onCatchUp = actions?.onCatchUp;
  const catchUp: ContextMenuItem[] =
    onCatchUp && !ended
      ? [{ label: "Catch up", onClick: () => onCatchUp(follow.id) }]
      : [];
  // A derived item ends with the one it came from, so it has no end of its own to move.
  let items: ContextMenuItem[] = [open, extend, ...catchUp, stop];
  if (derived) {
    items = [open, ...catchUp, stop];
  } else if (row.endingSoon) {
    items = [extend, open, ...catchUp, stop];
  }

  return (
    <li
      className={[
        styles.row,
        derived ? styles.derived : "",
        ended ? styles.ended : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <Icon
        aria-label={KIND_NAMES[follow.kind]}
        className={styles.icon}
        role="img"
        size={14}
      />
      <span className={styles.text}>
        <span className={styles.title} title={follow.title}>
          {follow.title}
        </span>
        <span className={styles.subtitle}>{row.subtitle}</span>
        {follow.unreachable && !ended && (
          <span className={styles.warning}>
            <WarningIcon aria-hidden size={12} />
            {follow.unreachable}
          </span>
        )}
      </span>
      {actions && (
        <span className={styles.menu}>
          <OverflowMenu items={items} title={`${follow.title} actions`} />
        </span>
      )}
    </li>
  );
}
