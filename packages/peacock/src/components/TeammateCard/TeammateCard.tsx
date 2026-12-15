import type {
  TeammateAvatar as TeammateLook,
  TeammateColor,
} from "@argus/remote-protocol";
import type { MouseEvent, ReactNode } from "react";
import { PlusIcon } from "../../icons/Icons";
import { Badge, StatusDot } from "../Badge/Badge";
import { TeammateAvatar } from "../TeammateAvatar/TeammateAvatar";
import { TeammateThreadSurfaceIcon } from "../TeammateThreadList/TeammateThreadList";
import styles from "./TeammateCard.module.css";

export type TeammateCardStatus = "idle" | "paused" | "working";

export interface TeammateCardMessage {
  text: string;
  /** `working`: accent; `warning`: its last turn failed; `muted`: nothing said yet. */
  tone: "muted" | "plain" | "warning" | "working";
  /** Where it was said; omit for the app. */
  surface?: "handoff" | "linear" | "slack" | null;
}

export interface TeammateCardProps {
  name: string;
  handle: string;
  tagline?: string;
  color: TeammateColor;
  avatar: TeammateLook;
  status: TeammateCardStatus;
  /** The last-message line; null when the tagline already says enough. */
  message?: TeammateCardMessage | null;
  /** When it was said: "2h ago". */
  timeLabel?: string | null;
  /** "3 duties · next Wed at 9:00". */
  footer: string;
  /** A duty report nobody has read. */
  unread?: boolean;
  onOpen?: () => void;
  onContextMenu?: (event: MouseEvent<HTMLButtonElement>) => void;
}

const MESSAGE_TONES: Record<TeammateCardMessage["tone"], string> = {
  muted: styles.muted,
  plain: "",
  warning: styles.warning,
  working: styles.working,
};

/** One teammate on the team page: who, what it is doing or last said, and its duties. */
export function TeammateCard({
  avatar,
  color,
  footer,
  handle,
  message,
  name,
  onContextMenu,
  onOpen,
  status,
  tagline,
  timeLabel,
  unread,
}: TeammateCardProps) {
  return (
    <button
      className={styles.card}
      type="button"
      onClick={onOpen}
      onContextMenu={onContextMenu}
    >
      <span className={styles.identity}>
        <span className={styles.avatar}>
          <TeammateAvatar avatar={avatar} color={color} name={name} size={48} />
          {status === "working" && (
            <span aria-hidden className={styles.workingDot} />
          )}
        </span>
        <span className={styles.who}>
          <span className={styles.name}>{name}</span>
          <span className={styles.handle}>@{handle}</span>
        </span>
        {status === "working" && (
          <Badge tone="accent">
            <StatusDot pulse tone="accent" />
            Working
          </Badge>
        )}
        {status === "paused" && <Badge tone="neutral">Paused</Badge>}
      </span>
      {tagline && <span className={styles.tagline}>{tagline}</span>}
      {message && (
        <span className={styles.message}>
          {message.surface && (
            <TeammateThreadSurfaceIcon
              className={styles.surface}
              size={12}
              surface={message.surface}
            />
          )}
          <span
            className={[styles.text, MESSAGE_TONES[message.tone]].join(" ")}
          >
            {message.text}
          </span>
          {timeLabel && <span className={styles.time}>{timeLabel}</span>}
        </span>
      )}
      <span className={styles.footer}>
        <span className={styles.footerText}>{footer}</span>
        {unread && <StatusDot aria-label="New report" tone="accent" />}
      </span>
    </button>
  );
}

/** The cards, as many columns of at least 300px as fit. */
export function TeammateCardGrid({ children }: { children: ReactNode }) {
  return <div className={styles.grid}>{children}</div>;
}

/** Where the grid would be when there is no teammate yet. */
export function TeammateCardPrompt({
  body,
  title,
  onClick,
}: {
  body: ReactNode;
  title: ReactNode;
  /** Omit where this client may not add one. */
  onClick?: () => void;
}) {
  return (
    <button
      className={[styles.card, styles.prompt].join(" ")}
      disabled={!onClick}
      type="button"
      onClick={onClick}
    >
      <span className={styles.identity}>
        <span className={styles.promptIcon}>
          <PlusIcon size={18} />
        </span>
        <span className={styles.who}>
          <span className={styles.name}>{title}</span>
        </span>
      </span>
      <span className={styles.promptBody}>{body}</span>
    </button>
  );
}
