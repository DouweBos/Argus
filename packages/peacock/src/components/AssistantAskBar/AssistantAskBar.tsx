import { type FormEvent, useState } from "react";
import { SendIcon, SparklesIcon } from "../../icons/Icons";
import { Button } from "../Button/Button";
import styles from "./AssistantAskBar.module.css";

export interface AssistantAskBarProps {
  onAsk: (question: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

/** A one-line question to the Argus assistant; its chat opens with the answer. */
export function AssistantAskBar({
  onAsk,
  placeholder = "Ask Argus to change a setting",
  disabled = false,
  className,
}: AssistantAskBarProps) {
  const [text, setText] = useState("");
  const question = text.trim();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!question || disabled) {
      return;
    }
    setText("");
    onAsk(question);
  };

  return (
    <form
      className={[styles.bar, className ?? ""].filter(Boolean).join(" ")}
      onSubmit={submit}
    >
      <SparklesIcon aria-hidden className={styles.icon} size={15} />
      <input
        aria-label="Ask Argus"
        className={styles.input}
        disabled={disabled}
        placeholder={placeholder}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {question && (
        <Button
          aria-label="Ask"
          disabled={disabled}
          type="submit"
          variant="send"
        >
          <SendIcon size={13} />
        </Button>
      )}
    </form>
  );
}
