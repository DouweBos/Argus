import type {
  TrackRecordDismissal,
  TrackRecordFunnel as Funnel,
} from "@argus/client-core";
import { useState } from "react";
import { Button } from "../Button/Button";
import styles from "./TrackRecordFunnel.module.css";

export interface TrackRecordFunnelProps {
  funnel: Funnel;
  /** Every dismissal, newest first, for Show All; the funnel keeps three. */
  allDismissals?: TrackRecordDismissal[];
  onShowAll?: () => void;
}

function Stage({
  count,
  label,
  of,
  tone,
}: {
  count: number;
  label: string;
  of: number;
  tone: string;
}) {
  const share = of > 0 ? Math.max(0.02, count / of) : 0;

  return (
    <div className={styles.stage}>
      <span className={styles.label}>{label}</span>
      <span className={styles.track}>
        <span
          className={[styles.fill, tone].join(" ")}
          style={{ width: `${Math.round(share * 100)}%` }}
        />
      </span>
      <span className={styles.count}>{count}</span>
    </div>
  );
}

/** Proposed → Kept → Merged, and why proposals were turned down. */
export function TrackRecordFunnel({
  allDismissals,
  funnel,
  onShowAll,
}: TrackRecordFunnelProps) {
  const [expanded, setExpanded] = useState(false);
  const dismissals =
    expanded && allDismissals ? allDismissals : funnel.dismissals;

  return (
    <div className={styles.funnel}>
      <div className={styles.stages}>
        <Stage
          count={funnel.proposed}
          label="Proposed"
          of={funnel.proposed}
          tone={styles.proposed}
        />
        <Stage
          count={funnel.kept}
          label="Kept"
          of={funnel.proposed}
          tone={styles.kept}
        />
        <Stage
          count={funnel.merged}
          label="Merged"
          of={funnel.proposed}
          tone={styles.merged}
        />
      </div>
      {dismissals.length > 0 && (
        <ul className={styles.dismissals}>
          {dismissals.map((d) => (
            <li key={`${d.title}:${d.reason}`}>
              <span className={styles.dismissedTitle}>{d.title}</span>
              {d.reason && <span> — {d.reason}</span>}
            </li>
          ))}
        </ul>
      )}
      {!expanded && funnel.moreDismissals > 0 && allDismissals && (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setExpanded(true);
            onShowAll?.();
          }}
        >
          Show All
        </Button>
      )}
    </div>
  );
}
