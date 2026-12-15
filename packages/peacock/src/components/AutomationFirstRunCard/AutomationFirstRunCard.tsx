import type { ReactNode } from "react";
import { PlayIcon } from "../../icons/Icons";
import { Button } from "../Button/Button";
import styles from "./AutomationFirstRunCard.module.css";

export interface AutomationFirstRunCardProps {
  /** What the first run will do: usually an `AutomationSentence` in the future tense. */
  sentence: ReactNode;
  /** Omit where this client may not run it. */
  onRunNow?: () => void;
  /** A run was just asked for. */
  starting?: boolean;
  /** "or wait until an issue is assigned to you"; null for a manual trigger. */
  waitFor?: string | null;
}

/** An automation that has never run: what its first run will do, and Run Now. */
export function AutomationFirstRunCard({
  onRunNow,
  sentence,
  starting,
  waitFor,
}: AutomationFirstRunCardProps) {
  return (
    <section className={styles.card}>
      <h2 className={styles.title}>It hasn't run yet</h2>
      {sentence}
      <div className={styles.actions}>
        {onRunNow && (
          <Button
            disabled={starting}
            leading={<PlayIcon size={12} />}
            size="sm"
            onClick={onRunNow}
          >
            {starting ? "Starting" : "Run Now"}
          </Button>
        )}
        {waitFor && <span className={styles.wait}>{waitFor}</span>}
      </div>
    </section>
  );
}
