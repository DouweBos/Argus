import {
  ArrowForwardIcon,
  ArrowUpRightIcon,
  ClockIcon,
  GaugeIcon,
  GearIcon,
  HistoryIcon,
  PencilIcon,
  PersonIcon,
  UndoIcon,
} from "../../icons/Icons";
import { Badge } from "../Badge/Badge";
import { Button } from "../Button/Button";
import styles from "./AssistantChangeCard.module.css";

export type AssistantChangeCardKind =
  | "automation"
  | "blueprint"
  | "setting"
  | "teammate"
  | "widget";

export interface AssistantChangeCardRow {
  key: string;
  label: string;
  /** Absent when there was nothing before, e.g. a new automation's schedule. */
  before?: string | null;
  after: string;
}

export interface AssistantChangeCardProps {
  kind: AssistantChangeCardKind;
  /** "Settings", "Paused automation", "Added a job". */
  title: string;
  /** The automation's, teammate's or blueprint's name. */
  subject?: string | null;
  rows: AssistantChangeCardRow[];
  /** A teammate's change to itself, as one line ("Now following #checkout until 29 Dec"): shown compact, in place of the card. */
  line?: string | null;
  undone?: boolean;
  /** Absent when the change can't be undone (a run, or the computer restarted since). */
  onUndo?: () => void;
  undoing?: boolean;
  /** A follow's offer to look back; absent once started, or on a client that may only look. */
  onCatchUp?: () => void;
  catchingUp?: boolean;
  /** The catch-up run, once started. */
  onViewRun?: () => void;
  className?: string;
}

const ICONS = {
  automation: ClockIcon,
  blueprint: PencilIcon,
  setting: GearIcon,
  teammate: PersonIcon,
  widget: GaugeIcon,
} as const;

/**
 * What the assistant changed (settings, an automation, a teammate, a blueprint, a widget): each
 * field's old and new value, with an Undo that puts them all back, or an
 * "undone" badge once it has.
 */
export function AssistantChangeCard({
  kind,
  title,
  subject,
  rows,
  line,
  undone = false,
  onUndo,
  undoing = false,
  onCatchUp,
  catchingUp = false,
  onViewRun,
  className,
}: AssistantChangeCardProps) {
  const Icon = ICONS[kind];
  const variant = line ? "ghost" : "secondary";
  const catchUp = !undone && (
    <>
      {onCatchUp && (
        <Button
          disabled={catchingUp}
          leading={<HistoryIcon size={12} />}
          size="sm"
          variant={variant}
          onClick={onCatchUp}
        >
          {catchingUp ? "Catching up" : "Catch up"}
        </Button>
      )}
      {onViewRun && (
        <Button
          leading={<ArrowUpRightIcon size={12} />}
          size="sm"
          variant="ghost"
          onClick={onViewRun}
        >
          View run
        </Button>
      )}
    </>
  );

  if (line) {
    return (
      <div
        className={[styles.line, undone ? styles.undone : "", className ?? ""]
          .filter(Boolean)
          .join(" ")}
      >
        <Icon className={styles.icon} size={12} />
        <span className={styles.lineText} title={line}>
          {line}
        </span>
        {catchUp}
        {undone ? (
          <span className={styles.undoneLabel}>Undone</span>
        ) : (
          onUndo && (
            <Button
              disabled={undoing}
              leading={<UndoIcon size={12} />}
              size="sm"
              variant="ghost"
              onClick={onUndo}
            >
              Undo
            </Button>
          )
        )}
      </div>
    );
  }

  return (
    <div
      className={[styles.card, undone ? styles.undone : "", className ?? ""]
        .filter(Boolean)
        .join(" ")}
    >
      <div className={styles.head}>
        <Icon className={styles.icon} size={12} />
        <span className={styles.heading}>
          <span className={styles.title}>{title}</span>
          {subject && <span className={styles.subject}>{subject}</span>}
        </span>
        {catchUp}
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
      {rows.length > 0 && (
        <ul className={styles.rows}>
          {rows.map((row) => (
            <li key={row.key} className={styles.row}>
              <span className={styles.label}>{row.label}</span>
              {row.before != null && (
                <>
                  <span className={styles.before}>{row.before}</span>
                  <ArrowForwardIcon
                    aria-hidden
                    className={styles.arrow}
                    size={10}
                  />
                  <span className={styles.hidden}>to</span>
                </>
              )}
              <span className={styles.after}>{row.after}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
