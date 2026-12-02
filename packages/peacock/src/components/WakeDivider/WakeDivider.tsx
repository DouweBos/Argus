import { ChatIcon, CheckIcon, ClockIcon, RefreshIcon } from "../../icons/Icons";
import styles from "./WakeDivider.module.css";

export type WakeReason =
  | "agent"
  | "command"
  | "message"
  | "other"
  | "scheduled"
  | "task";

export interface WakeDividerProps {
  reason: WakeReason | string;
  /** "A background agent finished". */
  label: string;
  className?: string;
}

function WakeIcon({ reason }: { reason: string }) {
  switch (reason) {
    case "scheduled":
      return <ClockIcon size={13} />;
    case "message":
      return <ChatIcon size={13} />;
    case "agent":
    case "command":
    case "task":
      return <CheckIcon size={13} />;
    default:
      return <RefreshIcon size={13} />;
  }
}

/** Where the agent took a turn nobody sent it, and why: a quiet rule across the transcript. */
export function WakeDivider({ reason, label, className }: WakeDividerProps) {
  return (
    <div
      role="separator"
      aria-label={label}
      className={[styles.divider, className].filter(Boolean).join(" ")}
    >
      <span className={styles.line} />
      <span className={styles.label}>
        <WakeIcon reason={reason} />
        {label}
      </span>
      <span className={styles.line} />
    </div>
  );
}
