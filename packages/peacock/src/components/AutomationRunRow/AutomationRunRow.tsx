import type { RemoteAutomationRunStatus } from "@argus/remote-protocol";
import { type ReactNode, useState } from "react";
import {
  CheckIcon,
  CloseIcon,
  MinusIcon,
  StopIcon,
  TrashIcon,
} from "../../icons/Icons";
import { Chip } from "../Chip/Chip";
import {
  ContextMenu,
  type ContextMenuPosition,
} from "../ContextMenu/ContextMenu";
import { StatusBulb } from "../StatusBulb/StatusBulb";
import styles from "./AutomationRunRow.module.css";

export interface AutomationRunRowProps {
  status: RemoteAutomationRunStatus;
  /** "2h ago". */
  when: string;
  /** The full date, on hover of `when`. */
  fullDate: string;
  /** What fired it: "Scheduled", "Assigned", "Run Now". */
  trigger: string;
  /** The issue or PR it was for, as a pill: `acme/app#12`. */
  item?: string | null;
  /** "3 proposals", "Skipped: no new issues". */
  outcome: string;
  duration: string;
  cost: string;
  /** A report nobody has read yet. */
  unread?: boolean;
  /** Inline, e.g. Cancel while it runs. */
  actions?: ReactNode;
  onOpen: () => void;
  /** Offered only in the row's context menu. */
  onDelete?: () => void;
}

export function RunOutcomeIcon({
  status,
}: {
  status: RemoteAutomationRunStatus;
}) {
  switch (status) {
    case "running":
    case "queued":
      return <StatusBulb pulse size="sm" tone="success" />;
    case "succeeded":
      return <CheckIcon className={styles.succeeded} size={13} />;
    case "failed":
      return <CloseIcon className={styles.failed} size={13} />;
    case "skipped":
      return <MinusIcon className={styles.muted} size={13} />;
    case "cancelled":
      return <StopIcon className={styles.muted} size={12} />;
  }
}

/** One run of an automation, as its Overview lists it. */
export function AutomationRunRow({
  actions,
  cost,
  duration,
  fullDate,
  item,
  onDelete,
  onOpen,
  outcome,
  status,
  trigger,
  unread,
  when,
}: AutomationRunRowProps) {
  const [menu, setMenu] = useState<ContextMenuPosition | null>(null);

  return (
    <div
      className={[styles.row, unread ? styles.unread : ""]
        .filter(Boolean)
        .join(" ")}
      onContextMenu={(e) => {
        if (onDelete) {
          e.preventDefault();
          setMenu({ x: e.clientX, y: e.clientY });
        }
      }}
    >
      <button className={styles.main} type="button" onClick={onOpen}>
        <span aria-label={status} className={styles.icon}>
          <RunOutcomeIcon status={status} />
        </span>
        <span className={styles.when} title={fullDate}>
          {when}
        </span>
        <span className={styles.trigger}>{trigger}</span>
        {item && (
          <Chip mono className={styles.item}>
            {item}
          </Chip>
        )}
        <span className={styles.outcome}>{outcome}</span>
        <span className={styles.figure}>{duration}</span>
        <span className={styles.figure}>{cost}</span>
      </button>
      {actions && <div className={styles.actions}>{actions}</div>}
      {menu && onDelete && (
        <ContextMenu
          items={[
            {
              label: "Delete",
              icon: <TrashIcon size={12} />,
              danger: true,
              onClick: onDelete,
            },
          ]}
          position={menu}
          onClose={() => setMenu(null)}
        />
      )}
    </div>
  );
}
