import type { ReactNode } from "react";
import { ArchiveIcon, CloseIcon } from "../../icons/Icons";
import { FlatIconButton } from "../FlatIconButton/FlatIconButton";
import {
  TeammateThreadSurfaceIcon,
  type TeammateThreadSurface,
} from "../TeammateThreadList/TeammateThreadList";
import styles from "./TeammateThreadPanel.module.css";

export interface TeammateThreadPanelProps {
  /** Null until the thread is known. */
  surface: TeammateThreadSurface | null;
  /** Empty until something is said in it. */
  title: string;
  /** Omit where this client may not archive it. */
  onArchive?: () => void;
  onClose: () => void;
  /** The thread's transcript and composer. */
  children: ReactNode;
}

/** A thread opened beside a teammate's main chat, the way a chat app shows a thread. */
export function TeammateThreadPanel({
  children,
  onArchive,
  onClose,
  surface,
  title,
}: TeammateThreadPanelProps) {
  return (
    <aside aria-label="Thread" className={styles.panel}>
      <header className={styles.header}>
        {surface && (
          <TeammateThreadSurfaceIcon
            className={styles.icon}
            size={13}
            surface={surface}
          />
        )}
        <span className={styles.title}>{title || "Thread"}</span>
        {onArchive && (
          <FlatIconButton
            icon={<ArchiveIcon size={13} />}
            label="Archive"
            size="sm"
            onClick={onArchive}
          />
        )}
        <FlatIconButton
          icon={<CloseIcon size={11} />}
          label="Close"
          size="sm"
          onClick={onClose}
        />
      </header>
      <div className={styles.body}>{children}</div>
    </aside>
  );
}
