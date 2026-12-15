import type { ReactNode } from "react";
import { SectionPanel } from "../SectionPanel/SectionPanel";
import { Spinner } from "../Spinner/Spinner";
import styles from "./AutomationOverview.module.css";

export interface AutomationOverviewProps {
  /** An icon tile, or the owning teammate's avatar for a duty. */
  icon: ReactNode;
  name: string;
  /** Usually an `AutomationSentence`. */
  sentence: ReactNode;
  /** Usually an `AutomationStatusLine`. */
  status: ReactNode;
  /** Runs still loading: a spinner where they go. */
  loading?: boolean;
  /** Never run: the first-run card, instead of the strip and Runs. */
  firstRun?: ReactNode;
  /** Usually a `RunStrip`. */
  strip?: ReactNode;
  /** Usually a `TrackRecordFunnel`; omit until it has proposed something. */
  trackRecord?: ReactNode;
  /** Usually an `AutomationMemorySummary`; omit without memories. */
  memory?: ReactNode;
  runCount: number;
  /** One `AutomationRunRow` per run, newest first. */
  runs?: ReactNode;
}

/** What an automation does, and whether it is working: a column at most 880px wide. */
export function AutomationOverview({
  firstRun,
  icon,
  loading,
  memory,
  name,
  runCount,
  runs,
  sentence,
  status,
  strip,
  trackRecord,
}: AutomationOverviewProps) {
  return (
    <div className={styles.column}>
      <header className={styles.header}>
        <span className={styles.icon}>{icon}</span>
        <div className={styles.heading}>
          <h1 className={styles.name}>{name}</h1>
          {sentence}
        </div>
      </header>
      {status}
      {loading ? (
        <div className={styles.loading}>
          <Spinner />
        </div>
      ) : (
        (firstRun ?? (
          <>
            {strip}
            {trackRecord && (
              <SectionPanel plain title="Track record">
                {trackRecord}
              </SectionPanel>
            )}
            {memory && (
              <SectionPanel plain title="Memory">
                {memory}
              </SectionPanel>
            )}
            <SectionPanel plain meta={String(runCount)} title="Runs">
              <div className={styles.runs}>{runs}</div>
            </SectionPanel>
          </>
        ))
      )}
    </div>
  );
}
