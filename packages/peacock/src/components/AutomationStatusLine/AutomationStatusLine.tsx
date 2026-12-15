import { WarningIcon } from "../../icons/Icons";
import { Button } from "../Button/Button";
import { StatusBulb } from "../StatusBulb/StatusBulb";
import styles from "./AutomationStatusLine.module.css";

export type AutomationStatusTone = "neutral" | "running" | "warning";

export interface AutomationStatusLineProps {
  /** "Running now · 3m", "Next run tomorrow at 9:00", "Paused". */
  text: string;
  tone?: AutomationStatusTone;
  /** Open, Turn On, Open Run. */
  actionLabel?: string;
  onAction?: () => void;
  /** The next few run times, shown on hover of a scheduled line. */
  upcoming?: string[];
}

/** Where an automation stands right now, with its one action. */
export function AutomationStatusLine({
  actionLabel,
  onAction,
  text,
  tone = "neutral",
  upcoming = [],
}: AutomationStatusLineProps) {
  return (
    <div
      className={[styles.line, tone === "warning" ? styles.warning : ""]
        .filter(Boolean)
        .join(" ")}
    >
      {tone === "running" && <StatusBulb pulse size="sm" tone="success" />}
      {tone === "warning" && <WarningIcon size={13} />}
      <span className={styles.text} tabIndex={upcoming.length ? 0 : undefined}>
        {text}
        {upcoming.length > 0 && (
          <span className={styles.upcoming} role="tooltip">
            <span className={styles.upcomingTitle}>Next runs</span>
            {upcoming.map((when) => (
              <span key={when}>{when}</span>
            ))}
          </span>
        )}
      </span>
      {actionLabel && onAction && (
        <Button size="sm" variant="secondary" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}
