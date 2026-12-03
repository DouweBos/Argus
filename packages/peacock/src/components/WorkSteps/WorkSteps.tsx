import { CheckIcon } from "../../icons/Icons";
import { ThinkingDots } from "../ThinkingDots/ThinkingDots";
import styles from "./WorkSteps.module.css";

export interface WorkStepsProps {
  /** "Working on your app" while working; "Updated your app", "Tried it on the iPhone" once done. */
  labels: string[];
  /** The agent is still on this turn. */
  working?: boolean;
  className?: string;
}

/** A turn's work in plain words, for people who don't read code: one quiet line, no tool calls. */
export function WorkSteps({
  labels,
  working = false,
  className,
}: WorkStepsProps) {
  return (
    <div
      aria-live={working ? "polite" : undefined}
      className={[styles.row, className].filter(Boolean).join(" ")}
    >
      <span className={working ? styles.badgeWorking : styles.badgeDone}>
        {working ? <ThinkingDots slow /> : <CheckIcon size={10} />}
      </span>
      <span className={styles.label}>{labels.join(" · ")}</span>
    </div>
  );
}
