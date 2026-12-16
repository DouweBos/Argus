import {
  followGroups,
  followingEmptyMessage,
  type SignalFollow,
} from "@argus/client-core";
import { type FormEvent, useState } from "react";
import { PlusIcon } from "../../icons/Icons";
import { Button } from "../Button/Button";
import { Input } from "../Input/Input";
import styles from "./FollowingList.module.css";
import { FollowingRow, type FollowingRowActions } from "./FollowingRow";

export type { FollowingRowActions };

export interface FollowingListProps {
  follows: readonly SignalFollow[];
  /** The teammate's handle when this is one of its duties; the empty state tells you to send it links. */
  handle?: string | null;
  /** Follows a pasted link; rejects with the computer's reason. Absent on a client that may only look. */
  onAdd?: (url: string) => Promise<void>;
  /** With `onAdd`: the row menu's Open, Extend, Catch up and Stop following. */
  actions?: FollowingRowActions;
  /** Why the last Extend or Stop following failed. */
  error?: string | null;
  /** For stories and tests; the end labels count from it. */
  now?: number;
}

/**
 * A signal trigger's Following section: what it follows beyond its projects,
 * derived items under the one they came from, ended ones dimmed below.
 */
export function FollowingList({
  actions,
  error: actionError,
  follows,
  handle,
  now = Date.now(),
  onAdd,
}: FollowingListProps) {
  const [adding, setAdding] = useState(false);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { active, ended } = followGroups(follows, now);
  const rowActions = onAdd ? actions : undefined;

  const close = () => {
    setAdding(false);
    setUrl("");
    setError(null);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const link = url.trim();
    if (!onAdd || link === "" || busy) {
      return;
    }
    setBusy(true);
    setError(null);
    onAdd(link)
      .then(close, (err: unknown) =>
        setError(err instanceof Error ? err.message : String(err)),
      )
      .finally(() => setBusy(false));
  };

  return (
    <div className={styles.section}>
      <div className={styles.head}>
        <span className={styles.label}>Following</span>
        {onAdd && !adding && (
          <Button
            leading={<PlusIcon size={12} />}
            size="sm"
            variant="ghost"
            onClick={() => setAdding(true)}
          >
            Add
          </Button>
        )}
      </div>
      {actionError && <span className={styles.error}>{actionError}</span>}
      {adding && (
        <form className={styles.add} onSubmit={submit}>
          <div className={styles.addRow}>
            <Input
              autoFocus
              aria-label="Link to follow"
              disabled={busy}
              placeholder="Paste a Slack, GitHub or Linear link"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && close()}
            />
            <Button
              disabled={busy || url.trim() === ""}
              size="sm"
              type="submit"
            >
              {busy ? "Adding" : "Follow"}
            </Button>
            <Button size="sm" variant="ghost" onClick={close}>
              Cancel
            </Button>
          </div>
          {error && <span className={styles.error}>{error}</span>}
        </form>
      )}
      {active.length === 0 && ended.length === 0 ? (
        <p className={styles.empty}>{followingEmptyMessage(handle)}</p>
      ) : (
        <>
          {active.length > 0 && (
            <ul className={styles.rows}>
              {active.map((row) => (
                <FollowingRow
                  key={row.follow.id}
                  actions={rowActions}
                  now={now}
                  row={row}
                />
              ))}
            </ul>
          )}
          {ended.length > 0 && (
            <>
              <span className={styles.groupLabel}>Ended</span>
              <ul className={styles.rows}>
                {ended.map((row) => (
                  <FollowingRow
                    ended
                    key={row.follow.id}
                    actions={rowActions}
                    now={now}
                    row={row}
                  />
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  );
}
