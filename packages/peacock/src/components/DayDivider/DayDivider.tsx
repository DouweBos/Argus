import type { ReactNode } from "react";
import styles from "./DayDivider.module.css";

export interface DayDividerProps {
  /** "Today", "Yesterday", "Saturday, December 5". */
  label: string;
  /**
   * The day's rows. With them, the label sticks to the top of the scroller
   * while they scroll past, and the next day's section pushes it away.
   */
  children?: ReactNode;
  className?: string;
}

/**
 * A transcript's day divider: a hairline with the day's label on it as a pill.
 * Sticky works because the label is confined to its own day's section.
 */
export function DayDivider({ label, children, className }: DayDividerProps) {
  const divider = (
    <>
      <div className={styles.rule} role="separator" aria-label={label} />
      <div className={styles.head}>
        <span className={styles.pill}>{label}</span>
      </div>
    </>
  );
  if (children === undefined) {
    return (
      <div className={[styles.plain, className].filter(Boolean).join(" ")}>
        {divider}
      </div>
    );
  }

  return (
    <section
      aria-label={label}
      className={[styles.section, className].filter(Boolean).join(" ")}
    >
      {divider}
      {children}
    </section>
  );
}
