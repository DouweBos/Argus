/**
 * A pull request's checks grouped as GitHub's merge box groups them: failing,
 * in progress, skipped, passed, each a foldable header with its count. The
 * merge box unfolds it under its Checks cell; the Checks tab shows it in full.
 */

import { useState } from "react";
import { ChevronDownIcon, ChevronRightIcon } from "../../icons/Icons";
import { Badge } from "../Badge/Badge";
import { type CiStatusKind, CiStatusIcon } from "../CiRunCard/CiJobList";
import styles from "./PullRequestCheckGroups.module.css";

export type PullRequestCheckGroupKind =
  | "failing"
  | "in_progress"
  | "passed"
  | "skipped";

export interface PullRequestCheckRowData {
  id: string;
  status: CiStatusKind;
  /** `Workflow / Job (event)`. */
  title: string;
  /** "Started 7 minutes ago", muted after the title. */
  detail?: string;
  required?: boolean;
  /** Opens the check's run or its details page; the row is inert without it. */
  onOpen?: () => void;
}

export interface PullRequestCheckGroupData {
  kind: PullRequestCheckGroupKind;
  /** "2 failing checks". */
  label: string;
  rows: readonly PullRequestCheckRowData[];
  startsOpen: boolean;
}

export interface PullRequestCheckGroupsProps {
  groups: readonly PullRequestCheckGroupData[];
  /** Scrolls inside about eight rows, for the merge box; the Checks tab runs full height. */
  capped?: boolean;
  /** Its own bordered card, for the Checks tab; the merge box draws its own. */
  framed?: boolean;
  /** Said when there are no checks. */
  emptyNote?: string;
}

function CheckRow({ row }: { row: PullRequestCheckRowData }) {
  const body = (
    <>
      <CiStatusIcon size="sm" status={row.status} />
      <span className={styles.text}>
        <span className={styles.title}>{row.title}</span>
        {row.detail && <span className={styles.detail}>{row.detail}</span>}
      </span>
      {row.required && (
        <Badge tone="neutral" className={styles.required}>
          Required
        </Badge>
      )}
    </>
  );

  return row.onOpen ? (
    <button type="button" className={styles.row} onClick={row.onOpen}>
      {body}
    </button>
  ) : (
    <div className={styles.row}>{body}</div>
  );
}

/** Grouped check rows; failing and in-progress groups start open. */
export function PullRequestCheckGroups({
  groups,
  capped = false,
  framed = false,
  emptyNote = "No checks on this commit.",
}: PullRequestCheckGroupsProps) {
  const [folded, setFolded] = useState<
    Partial<Record<PullRequestCheckGroupKind, boolean>>
  >({});
  const frame = framed ? styles.framed : "";
  if (groups.length === 0) {
    return <div className={`${styles.empty} ${frame}`}>{emptyNote}</div>;
  }

  return (
    <div
      className={[styles.groups, capped && styles.capped, frame]
        .filter(Boolean)
        .join(" ")}
    >
      {groups.map((group) => {
        const open = !(folded[group.kind] ?? !group.startsOpen);

        return (
          <div key={group.kind} className={styles.group}>
            <button
              type="button"
              className={styles.header}
              aria-expanded={open}
              onClick={() => setFolded((f) => ({ ...f, [group.kind]: open }))}
            >
              {open ? (
                <ChevronDownIcon size={10} />
              ) : (
                <ChevronRightIcon size={10} />
              )}
              <span>{group.label}</span>
            </button>
            {open &&
              group.rows.map((row) => <CheckRow key={row.id} row={row} />)}
          </div>
        );
      })}
    </div>
  );
}
