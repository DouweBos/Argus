import { messageTimeLabel, messageTimeTooltip } from "@argus/client-core";
import styles from "./MessageTime.module.css";

export interface MessageTimeProps {
  /** Epoch milliseconds. */
  timestamp: number;
  className?: string;
}

/** "10:44 PM" (or "22:44"), with the full date and time as its tooltip. */
export function MessageTime({ timestamp, className }: MessageTimeProps) {
  const d = new Date(timestamp);

  return (
    <time
      className={[styles.time, className].filter(Boolean).join(" ")}
      dateTime={d.toISOString()}
      title={messageTimeTooltip(timestamp)}
    >
      {messageTimeLabel(timestamp)}
    </time>
  );
}

export interface MessageHeaderProps {
  /** "You", a guest's name, or the agent's; absent in a chat between you and the agent alone. */
  sender?: string;
  /** Absent while the message is still sending. */
  timestamp?: number;
  /** User bubbles sit at the trailing edge, so their header does too. */
  align?: "leading" | "trailing";
  className?: string;
}

/** The line above the first message of a run: who sent it (when named), then when. */
export function MessageHeader({
  sender,
  timestamp,
  align = "leading",
  className,
}: MessageHeaderProps) {
  return (
    <div
      className={[
        styles.header,
        align === "trailing" ? styles.trailing : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {sender && <span className={styles.sender}>{sender}</span>}
      {timestamp == null ? (
        <span className={styles.time}>Sending</span>
      ) : (
        <MessageTime timestamp={timestamp} />
      )}
    </div>
  );
}
