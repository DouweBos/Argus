import type { ReactNode } from "react";
import { StatusDot, type StatusTone } from "../Badge/Badge";
import styles from "./CompactAutomationRow.module.css";

export interface CompactAutomationRowProps {
  /** How its last run went; `idle` when it never ran. */
  tone: StatusTone;
  name: ReactNode;
  /** "Every weekday at 9:00", "Manual". */
  trigger: ReactNode;
  /** Its next run, else when it last ran. */
  timeLabel: ReactNode;
  onOpen?: () => void;
}

/** One automation in a short list: last run's dot, name, trigger and when. */
export function CompactAutomationRow({
  name,
  onOpen,
  timeLabel,
  tone,
  trigger,
}: CompactAutomationRowProps) {
  return (
    <button className={styles.row} type="button" onClick={onOpen}>
      <StatusDot tone={tone} />
      <span className={styles.name}>{name}</span>
      <span className={styles.trigger}>{trigger}</span>
      <span className={styles.time}>{timeLabel}</span>
    </button>
  );
}

/** Compact rows on one surface, hairlines between them. */
export function CompactAutomationList({ children }: { children: ReactNode }) {
  return <div className={styles.list}>{children}</div>;
}
