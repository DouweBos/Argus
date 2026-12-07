import type { ReactNode } from "react";
import styles from "./TranscriptDivider.module.css";

export interface TranscriptDividerProps {
  /** A 13px icon from `Icons`. */
  icon: ReactNode;
  label: string;
  className?: string;
}

/** A quiet rule across the transcript with a muted label: wakes, notes. */
export function TranscriptDivider({
  icon,
  label,
  className,
}: TranscriptDividerProps) {
  return (
    <div
      role="separator"
      aria-label={label}
      className={[styles.divider, className].filter(Boolean).join(" ")}
    >
      <span className={styles.line} />
      <span className={styles.label}>
        {icon}
        <span className={styles.text}>{label}</span>
      </span>
      <span className={styles.line} />
    </div>
  );
}
