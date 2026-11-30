import { type ReactNode, useLayoutEffect, useRef } from "react";
import { StatusDot } from "../Badge/Badge";
import { ThinkingDots } from "../ThinkingDots/ThinkingDots";
import styles from "./ActivityRow.module.css";

/** More than the clamped lines ever show, so a long stream stays cheap to lay out. */
const THINKING_TAIL = 600;

export interface ActivityRowProps {
  /** What the agent is doing: a verb, a tool ("Editing main.ts") or "Waiting for permission". */
  label: ReactNode;
  /** `blocked` waits on the user: a still warning dot and no dots after the label. */
  state?: "blocked" | "working";
  /** Reasoning the agent is still writing; its last lines show muted under the label. */
  thinking?: string;
  className?: string;
}

/**
 * The agent's activity at the foot of a transcript: a pulsing dot, what it is
 * doing, and while it thinks out loud, the newest few lines of that thinking.
 */
export function ActivityRow({
  label,
  state = "working",
  thinking,
  className,
}: ActivityRowProps) {
  const working = state === "working";
  const tail = thinking?.trim().slice(-THINKING_TAIL) ?? "";

  return (
    <div className={[styles.root, className].filter(Boolean).join(" ")}>
      <div className={styles.line}>
        <StatusDot tone={working ? "accent" : "warning"} pulse={working} />
        <span className={styles.label}>{label}</span>
        {working && <ThinkingDots />}
      </div>
      {tail && <ThinkingTail text={tail} />}
    </div>
  );
}

function ThinkingTail({ text }: { text: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  // Fade the top edge only once older lines are cut off; set on the node to skip a re-render per batch.
  useLayoutEffect(() => {
    const box = boxRef.current;
    const inner = textRef.current;
    if (box && inner) {
      box.toggleAttribute(
        "data-clipped",
        inner.offsetHeight > box.clientHeight + 1,
      );
    }
  }, [text]);

  return (
    <div ref={boxRef} className={styles.thinking}>
      <div ref={textRef}>{text}</div>
    </div>
  );
}
