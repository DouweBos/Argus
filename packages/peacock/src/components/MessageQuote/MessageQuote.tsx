import { CloseIcon } from "../../icons/Icons";
import styles from "./MessageQuote.module.css";

export interface MessageQuoteProps {
  /** The quoted words; clipped to two lines. */
  text: string;
  /** Labels it "You" or "Agent"; omitted, no label. */
  role?: "assistant" | "system" | "user";
  /** Jump to the quoted message. */
  onActivate?: () => void;
  /** Shows an × that drops the quote, e.g. the composer's pending reply. */
  onDismiss?: () => void;
  className?: string;
}

const roleLabel = (role: MessageQuoteProps["role"]): string | null => {
  switch (role) {
    case "user":
      return "You";
    case "assistant":
      return "Agent";
    default:
      return null;
  }
};

/** A quote bar and the clipped words of the message a reply answers: above a user bubble, or as the composer's chip. */
export function MessageQuote({
  text,
  role,
  onActivate,
  onDismiss,
  className,
}: MessageQuoteProps) {
  const label = roleLabel(role);
  const body = (
    <>
      {label && <span className={styles.role}>{label}</span>}
      <span className={styles.text}>{text}</span>
    </>
  );

  return (
    <div
      className={[styles.quote, onDismiss && styles.dismissible, className]
        .filter(Boolean)
        .join(" ")}
    >
      {onActivate ? (
        <button
          aria-label="Show quoted message"
          className={styles.body}
          type="button"
          onClick={onActivate}
        >
          {body}
        </button>
      ) : (
        <div className={styles.body}>{body}</div>
      )}
      {onDismiss && (
        <button
          aria-label="Remove quote"
          className={styles.dismiss}
          title="Remove quote"
          type="button"
          onClick={onDismiss}
        >
          <CloseIcon size={10} />
        </button>
      )}
    </div>
  );
}
