import {
  TeammateThreadSurfaceIcon,
  type TeammateThreadSurface,
} from "../TeammateThreadList/TeammateThreadList";
import styles from "./TeammateThreadReplies.module.css";

const SURFACE_NAMES: Record<TeammateThreadSurface, string> = {
  direct: "Chat",
  handoff: "Handoff",
  linear: "Linear",
  slack: "Slack",
};

export interface TeammateThreadRepliesProps {
  surface: TeammateThreadSurface;
  /** "3 replies · last reply 2m ago", or "Reply" before anyone answered. */
  label: string;
  /** Something came in that nobody has read. */
  unread?: boolean;
  /** Its thread is the one open beside the conversation. */
  active?: boolean;
  onOpen: () => void;
}

/** Under a thread's first message in a teammate's conversation: where it came from and its replies, Slack style. */
export function TeammateThreadReplies({
  active,
  label,
  onOpen,
  surface,
  unread,
}: TeammateThreadRepliesProps) {
  return (
    <button
      aria-pressed={active}
      className={[
        styles.replies,
        unread ? styles.unread : "",
        active ? styles.active : "",
      ].join(" ")}
      type="button"
      onClick={onOpen}
    >
      <span className={styles.surface}>
        <TeammateThreadSurfaceIcon size={11} surface={surface} />
        {SURFACE_NAMES[surface]}
      </span>
      {unread && <span aria-label="Unread" className={styles.dot} />}
      <span className={styles.label}>{label}</span>
    </button>
  );
}
