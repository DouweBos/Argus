import { ArrowForwardIcon, GearIcon, UndoIcon } from "../../icons/Icons";
import { Badge } from "../Badge/Badge";
import { Button } from "../Button/Button";
import styles from "./SettingsChangeCard.module.css";

export interface SettingsChangeCardRow {
  key: string;
  label: string;
  before: string;
  after: string;
}

export interface SettingsChangeCardProps {
  /** Where the settings live: "Settings", "Project Settings". */
  scopeTitle: string;
  rows: SettingsChangeCardRow[];
  undone?: boolean;
  /** Absent when the change can no longer be undone (the computer restarted since). */
  onUndo?: () => void;
  undoing?: boolean;
  className?: string;
}

/**
 * The assistant's settings change: each setting's old and new value, with an
 * Undo that puts them all back, or an "undone" badge once it has.
 */
export function SettingsChangeCard({
  scopeTitle,
  rows,
  undone = false,
  onUndo,
  undoing = false,
  className,
}: SettingsChangeCardProps) {
  return (
    <div
      className={[styles.card, undone ? styles.undone : "", className ?? ""]
        .filter(Boolean)
        .join(" ")}
    >
      <div className={styles.head}>
        <GearIcon size={12} />
        <span className={styles.scope}>{scopeTitle}</span>
        {undone ? (
          <Badge size="tag" tone="neutral">
            undone
          </Badge>
        ) : (
          onUndo && (
            <Button
              disabled={undoing}
              leading={<UndoIcon size={12} />}
              size="sm"
              variant="secondary"
              onClick={onUndo}
            >
              Undo
            </Button>
          )
        )}
      </div>
      <ul className={styles.rows}>
        {rows.map((row) => (
          <li key={row.key} className={styles.row}>
            <span className={styles.label}>{row.label}</span>
            <span className={styles.before}>{row.before}</span>
            <ArrowForwardIcon aria-hidden className={styles.arrow} size={10} />
            <span className={styles.hidden}>to</span>
            <span className={styles.after}>{row.after}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
