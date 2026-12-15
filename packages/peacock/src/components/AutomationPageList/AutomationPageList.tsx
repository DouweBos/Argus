import type { AutomationSection } from "@argus/client-core";
import type { ReactNode } from "react";
import {
  BookIcon,
  ClockIcon,
  FileIcon,
  FolderIcon,
  GaugeIcon,
  HomeIcon,
  WarningIcon,
} from "../../icons/Icons";
import styles from "./AutomationPageList.module.css";

export type AutomationPageId = AutomationSection | "overview";

export interface AutomationPageListRow {
  id: AutomationPageId;
  title: string;
  /** What it is set to now: "09:00 weekdays", "Argus, conductor +1". */
  summary?: string;
  /** Unsaved changes on this page: a dot. */
  changed?: boolean;
  /** It can't be saved as it is: the warning icon, over the dot. */
  invalid?: boolean;
}

const ICONS: Record<AutomationPageId, ReactNode> = {
  overview: <HomeIcon size={14} />,
  instructions: <FileIcon size={14} />,
  schedule: <ClockIcon size={14} />,
  scope: <FolderIcon size={14} />,
  behaviour: <GaugeIcon size={14} />,
  memory: <BookIcon size={14} />,
};

export interface AutomationPageListProps {
  rows: AutomationPageListRow[];
  selected: AutomationPageId;
  onSelect: (id: AutomationPageId) => void;
}

/** An automation's Overview and settings pages, each with what it is set to now. */
export function AutomationPageList({
  onSelect,
  rows,
  selected,
}: AutomationPageListProps) {
  return (
    <nav aria-label="Automation pages" className={styles.list}>
      {rows.map((row) => (
        <button
          aria-current={row.id === selected ? "page" : undefined}
          className={[styles.row, row.id === selected ? styles.selected : ""]
            .filter(Boolean)
            .join(" ")}
          key={row.id}
          type="button"
          onClick={() => onSelect(row.id)}
        >
          <span className={styles.icon}>{ICONS[row.id]}</span>
          <span className={styles.text}>
            <span className={styles.title}>{row.title}</span>
            {row.summary && (
              <span className={styles.summary}>{row.summary}</span>
            )}
          </span>
          {row.invalid ? (
            <span className={styles.warning} title="Can't be saved like this">
              <WarningIcon size={12} />
            </span>
          ) : (
            row.changed && (
              <span aria-label="Unsaved changes" className={styles.dot} />
            )
          )}
        </button>
      ))}
    </nav>
  );
}
