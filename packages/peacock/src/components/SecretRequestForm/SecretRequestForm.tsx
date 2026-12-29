import { type FormEvent, type KeyboardEvent, useState } from "react";
import { LockIcon } from "../../icons/Icons";
import { Button } from "../Button/Button";
import { Input } from "../Input/Input";
import styles from "./SecretRequestForm.module.css";

export interface SecretRequestFormProps {
  /** What the agent needs, e.g. "adb pairing code". */
  label: string;
  /** Why it needs it. */
  reason?: string;
  /** Where the value ends up, in words. */
  destination: string;
  onSubmit: (value: string) => void;
  /** No argument declines; a string is feedback for the agent. */
  onDecline: (feedback?: string) => void;
}

/**
 * An agent's `request_secret` card: a masked field whose value goes to the
 * host alone, never into the chat, and optional feedback that does. Clears
 * itself on submit.
 */
export function SecretRequestForm({
  label,
  reason,
  destination,
  onSubmit,
  onDecline,
}: SecretRequestFormProps) {
  const [value, setValue] = useState("");
  const [feedback, setFeedback] = useState("");
  const trimmedFeedback = feedback.trim();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!value) {
      return;
    }
    const sent = value;
    setValue("");
    onSubmit(sent);
  };

  // Only the feedback goes; a secret typed alongside it is dropped.
  const sendFeedback = () => {
    if (!trimmedFeedback) {
      return;
    }
    setValue("");
    setFeedback("");
    onDecline(trimmedFeedback);
  };

  const feedbackKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      sendFeedback();
    }
  };

  return (
    <form className={styles.wrap} onSubmit={submit} autoComplete="off">
      <div className={styles.title}>
        <LockIcon size={12} />
        <span>{label}</span>
      </div>
      {reason && <p className={styles.reason}>{reason}</p>}
      <Input
        mono
        type="password"
        autoComplete="off"
        spellCheck={false}
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <p className={styles.note}>{destination} It never appears in the chat.</p>
      <textarea
        className={styles.feedback}
        aria-label="Feedback to the agent"
        placeholder="Feedback to the agent (optional)"
        rows={2}
        value={feedback}
        onChange={(e) => setFeedback(e.target.value)}
        onKeyDown={feedbackKeyDown}
      />
      <div className={styles.actions}>
        <Button type="submit" variant="primary" size="sm" disabled={!value}>
          Send securely
        </Button>
        {trimmedFeedback ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={sendFeedback}
          >
            Send feedback
          </Button>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onDecline()}
          >
            Decline
          </Button>
        )}
      </div>
    </form>
  );
}
