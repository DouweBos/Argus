import type { ComponentType } from "react";
import {
  GuestsIcon,
  HashIcon,
  HistoryIcon,
  LinearIcon,
  WarningIcon,
  type IconProps,
} from "../../icons/Icons";
import { Button } from "../Button/Button";
import styles from "./TeammateThreadList.module.css";

/** Where a teammate conversation started; `direct` beside the main chat is an earlier chat. */
export type TeammateThreadSurface = "direct" | "handoff" | "linear" | "slack";

const SURFACE_LABELS: Record<TeammateThreadSurface, string> = {
  direct: "Earlier chat",
  handoff: "From a teammate",
  linear: "Linear",
  slack: "Slack",
};

const SURFACE_ICONS: Record<TeammateThreadSurface, ComponentType<IconProps>> = {
  direct: HistoryIcon,
  handoff: GuestsIcon,
  linear: LinearIcon,
  slack: HashIcon,
};

/** The icon for where a teammate conversation started. */
export function TeammateThreadSurfaceIcon({
  surface,
  ...props
}: IconProps & { surface: TeammateThreadSurface }) {
  const Icon = SURFACE_ICONS[surface];

  return <Icon {...props} />;
}

export interface TeammateThreadListItem {
  id: string;
  /** Empty until something is said in it. */
  title: string;
  surface: TeammateThreadSurface;
  /** When its last message was: "2h ago". */
  lastMessageLabel: string;
  /** Its last turn stopped short. */
  failed?: boolean;
}

export interface TeammateThreadListProps {
  threads: TeammateThreadListItem[];
  selectedId?: string | null;
  onOpen: (threadId: string) => void;
  /** Omit where this client may not archive one. */
  onArchive?: (threadId: string) => void;
}

/** A teammate's threads beside its main chat, newest message first, like a message list. */
export function TeammateThreadList({
  onArchive,
  onOpen,
  selectedId,
  threads,
}: TeammateThreadListProps) {
  return (
    <nav aria-label="Threads" className={styles.list}>
      <div className={styles.head}>
        <span className={styles.title}>Threads</span>
      </div>
      {threads.length === 0 && (
        <p className={styles.empty}>
          Conversations from Slack, Linear and other teammates show up here.
        </p>
      )}
      {threads.map((thread) => (
        <div
          className={[
            styles.item,
            thread.id === selectedId ? styles.selected : "",
          ].join(" ")}
          key={thread.id}
        >
          <button
            aria-current={thread.id === selectedId ? "page" : undefined}
            className={styles.open}
            type="button"
            onClick={() => onOpen(thread.id)}
          >
            <span className={styles.text}>
              <span className={styles.threadTitle}>
                {thread.title || "New conversation"}
              </span>
              <span className={styles.when}>
                {thread.failed ? (
                  <WarningIcon
                    aria-label="Stopped"
                    className={styles.failedIcon}
                    size={10}
                  />
                ) : (
                  <TeammateThreadSurfaceIcon
                    size={10}
                    surface={thread.surface}
                  />
                )}
                {SURFACE_LABELS[thread.surface]} · {thread.lastMessageLabel}
              </span>
            </span>
          </button>
          {onArchive && (
            <Button
              className={styles.archive}
              size="sm"
              variant="ghost"
              onClick={() => onArchive(thread.id)}
            >
              Archive
            </Button>
          )}
        </div>
      ))}
    </nav>
  );
}
