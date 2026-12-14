/** A GitHub or GitLab issue's state icon: open, or closed (done). */

import { IssueClosedIcon, IssueOpenedIcon } from "../../icons/Icons";
import styles from "./IssueState.module.css";

export type IssueStateKind = "closed" | "open";

export function IssueState({
  state,
  size = 12,
  className,
}: {
  state: IssueStateKind;
  size?: number;
  className?: string;
}) {
  const Icon = state === "closed" ? IssueClosedIcon : IssueOpenedIcon;
  const label = state === "closed" ? "Closed issue" : "Open issue";

  return (
    <span
      className={[styles.root, styles[state], className ?? ""]
        .filter(Boolean)
        .join(" ")}
      role="img"
      aria-label={label}
      title={label}
    >
      <Icon size={size} />
    </span>
  );
}
