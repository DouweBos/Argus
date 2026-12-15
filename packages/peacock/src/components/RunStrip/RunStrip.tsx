import type { RemoteAutomationRunStatus } from "@argus/remote-protocol";
import { type SyntheticEvent, useState } from "react";
import styles from "./RunStrip.module.css";

export interface RunStripBarView {
  id: string;
  status: RemoteAutomationRunStatus;
  /** 0…1 of the longest run in the strip. */
  height: number;
  /** "Nov 3, 09:00". */
  time: string;
  /** "3 proposals", "Failed: out of credits". */
  outcome: string;
  duration: string;
  cost: string;
}

export interface RunStripProps {
  /** Oldest first. */
  bars: RunStripBarView[];
  /** "26 succeeded · 2 failed · 2 skipped · $12.40". */
  summary: string;
  onOpen: (runId: string) => void;
}

const TONE: Record<RemoteAutomationRunStatus, string> = {
  succeeded: styles.succeeded,
  failed: styles.failed,
  skipped: styles.skipped,
  cancelled: styles.cancelled,
  running: styles.running,
  queued: styles.running,
};

/** An automation's last runs as bars: colour is the outcome, height the duration. */
export function RunStrip({ bars, onOpen, summary }: RunStripProps) {
  const [hovered, setHovered] = useState<{
    index: number;
    left: number;
  } | null>(null);
  const bar = hovered === null ? null : bars[hovered.index];
  const show = (index: number) => (e: SyntheticEvent<HTMLButtonElement>) => {
    const slot = e.currentTarget;
    setHovered({ index, left: slot.offsetLeft + slot.offsetWidth / 2 });
  };

  return (
    <div className={styles.strip}>
      <div className={styles.bars} onPointerLeave={() => setHovered(null)}>
        {bars.map((b, i) => (
          <button
            aria-label={`${b.time}: ${b.outcome}`}
            className={styles.slot}
            key={b.id}
            type="button"
            onBlur={() => setHovered(null)}
            onClick={() => onOpen(b.id)}
            onFocus={show(i)}
            onPointerEnter={show(i)}
          >
            <span
              className={[styles.bar, TONE[b.status]].join(" ")}
              style={{ height: `${Math.round(b.height * 100)}%` }}
            />
          </button>
        ))}
        {bar && hovered && (
          <div
            className={styles.tooltip}
            role="tooltip"
            style={{ left: hovered.left }}
          >
            <span className={styles.tooltipTime}>{bar.time}</span>
            <span>{bar.outcome}</span>
            <span className={styles.tooltipFigures}>
              {bar.duration} · {bar.cost}
            </span>
          </div>
        )}
      </div>
      <p className={styles.summary}>{summary}</p>
    </div>
  );
}
