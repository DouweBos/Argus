import { Fragment, type ReactNode } from "react";
import styles from "./NowStrip.module.css";

export interface NowStripPart {
  id: string;
  label: ReactNode;
  /** Opens what the part counts. */
  onClick: () => void;
}

/** One line of what is happening now, each part a way into it; nothing when there's nothing to say. */
export function NowStrip({ parts }: { parts: NowStripPart[] }) {
  if (parts.length === 0) {
    return null;
  }

  return (
    <div className={styles.strip}>
      {parts.map((part, index) => (
        <Fragment key={part.id}>
          {index > 0 && (
            <span aria-hidden className={styles.separator}>
              ·
            </span>
          )}
          <button className={styles.part} type="button" onClick={part.onClick}>
            {part.label}
          </button>
        </Fragment>
      ))}
    </div>
  );
}
