import type { ReactNode } from "react";
import { GridScreenSection } from "../GridScreen/GridScreen";
import { HomeLink } from "../HomeOverview/HomeOverview";
import styles from "./TeammatesListView.module.css";

export interface TeammatesListViewProps {
  /** Upcoming and New Teammate, trailing. */
  toolbar?: ReactNode;
  /** The Now strip; renders nothing when it has nothing to say. */
  now?: ReactNode;
  /** The card grid, or the first-teammate prompt. */
  children: ReactNode;
  /** The background automations section; omit when there are none. */
  background?: {
    count: number;
    rows: ReactNode;
    onShowAll: () => void;
  };
}

/** The team page: a readable column on the window canvas, cards, then the background automations. */
export function TeammatesListView({
  background,
  children,
  now,
  toolbar,
}: TeammatesListViewProps) {
  return (
    <div className={styles.canvas}>
      <div className={styles.column}>
        {toolbar && <div className={styles.toolbar}>{toolbar}</div>}
        {now}
        {children}
        {background && (
          <GridScreenSection
            actions={
              <HomeLink onClick={background.onShowAll}>Show All</HomeLink>
            }
            count={background.count}
            title="Background automations"
          >
            {background.rows}
          </GridScreenSection>
        )}
      </div>
    </div>
  );
}
