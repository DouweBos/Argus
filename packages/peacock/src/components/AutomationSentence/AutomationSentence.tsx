import type {
  AutomationSection,
  AutomationSentencePart,
} from "@argus/client-core";
import styles from "./AutomationSentence.module.css";

export interface AutomationSentenceProps {
  parts: AutomationSentencePart[];
  /** Opens the settings page a linked part names; omit for plain text. */
  onOpenPage?: (page: AutomationSection) => void;
  className?: string;
}

/** What an automation does, in one sentence; its settings link to their page. */
export function AutomationSentence({
  className,
  onOpenPage,
  parts,
}: AutomationSentenceProps) {
  return (
    <p className={[styles.sentence, className].filter(Boolean).join(" ")}>
      {parts.map((part, i) => {
        const page = part.page;

        return page && onOpenPage ? (
          <button
            className={styles.link}
            key={`${i}:${part.text}`}
            type="button"
            onClick={() => onOpenPage(page)}
          >
            {part.text}
          </button>
        ) : (
          <span key={`${i}:${part.text}`}>{part.text}</span>
        );
      })}
    </p>
  );
}
