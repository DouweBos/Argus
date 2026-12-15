import type { RemoteAutomationMemory } from "@argus/remote-protocol";
import { Button } from "../Button/Button";
import styles from "./AutomationOverview.module.css";

export interface AutomationMemorySummaryProps {
  memories: Pick<
    RemoteAutomationMemory,
    "description" | "name" | "updated_at"
  >[];
  /** Opens the Memory page. */
  onShowAll: () => void;
}

/** How many memories it keeps, the three newest, and the way to the rest. */
export function AutomationMemorySummary({
  memories,
  onShowAll,
}: AutomationMemorySummaryProps) {
  const newest = [...memories]
    .sort((a, b) => b.updated_at - a.updated_at)
    .slice(0, 3);

  return (
    <div className={styles.memory}>
      <span className={styles.memoryCount}>
        {memories.length} {memories.length === 1 ? "memory" : "memories"}
      </span>
      <ul className={styles.memoryList}>
        {newest.map((m) => (
          <li key={m.name}>
            <span className={styles.memoryName}>{m.name}</span>
            {m.description && <span> — {m.description}</span>}
          </li>
        ))}
      </ul>
      <Button size="sm" variant="ghost" onClick={onShowAll}>
        Show All
      </Button>
    </div>
  );
}
