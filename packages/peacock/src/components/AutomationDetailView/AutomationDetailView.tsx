import type { ReactNode } from "react";
import { ClockIcon } from "../../icons/Icons";
import { Banner } from "../Banner/Banner";
import { EmptyState } from "../EmptyState/EmptyState";
import { Spinner } from "../Spinner/Spinner";
import styles from "./AutomationDetailView.module.css";

export interface AutomationDetailViewProps {
  /** Null while loading, or once it turns out to be gone. */
  name: string | null;
  loading?: boolean;
  /** Enable switch, Run Now, the owning teammate, More, and Save Changes when there are changes. */
  toolbar?: ReactNode;
  error?: string | null;
  /** Usually an `AutomationPageList`. */
  pageList: ReactNode;
  /** The open page: the Overview or one settings page. */
  children: ReactNode;
  /** The way back from a missing automation. */
  missingAction?: ReactNode;
}

/**
 * One automation: its pages listed on the left and the open one beside them,
 * on the page canvas with a hairline between.
 */
export function AutomationDetailView({
  children,
  error,
  loading,
  missingAction,
  name,
  pageList,
  toolbar,
}: AutomationDetailViewProps) {
  if (name === null) {
    return loading ? (
      <div className={styles.loading}>
        <Spinner />
      </div>
    ) : (
      <EmptyState
        action={missingAction}
        body="It may have been deleted on the computer this is reading from."
        icon={<ClockIcon size={18} />}
        title="Automation not found"
      />
    );
  }

  return (
    <div className={styles.view}>
      {toolbar && <header className={styles.toolbar}>{toolbar}</header>}
      {error && <Banner tone="error">{error}</Banner>}
      <div className={styles.split}>
        <aside className={styles.pages}>{pageList}</aside>
        <div className={styles.page}>{children}</div>
      </div>
    </div>
  );
}
