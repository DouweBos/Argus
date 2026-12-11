import type { DeletePathsPreview } from "@argus/remote-protocol";
import { useId } from "react";
import {
  FileIcon,
  FolderIcon,
  TrashIcon,
  WarningIcon,
} from "../../icons/Icons";
import { Button } from "../Button/Button";
import { CalloutCard } from "../CalloutCard/CalloutCard";
import { Dialog } from "../Dialog/Dialog";
import { DialogBody } from "../Dialog/DialogBody";
import { DialogFooter } from "../Dialog/DialogFooter";
import { Spinner } from "../Spinner/Spinner";
import styles from "./DeletePathsDialog.module.css";

export interface DeletePathsDialogProps {
  /** The destructive button's label: the proposal's CTA label. */
  confirmLabel: string;
  /** Null while the host measures. */
  preview: DeletePathsPreview | null;
  /** Why measuring or deleting failed. */
  error?: string | null;
  /** A delete in flight. */
  deleting?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

const UNITS = ["KB", "MB", "GB", "TB"];

/** Decimal units, like Finder: `35.7 GB`, `812 KB`, `0 bytes`. */
export function formatByteCount(bytes: number): string {
  if (bytes < 1000) {
    return bytes === 1 ? "1 byte" : `${bytes} bytes`;
  }
  let value = bytes;
  let unit = "bytes";
  for (const next of UNITS) {
    if (value < 999.95) {
      break;
    }
    value /= 1000;
    unit = next;
  }

  return `${value < 10 ? value.toFixed(1) : value.toPrecision(3).replace(/\.0$/, "")} ${unit}`;
}

/** A basename with an extension reads as a file; anything else as a folder. */
function looksLikeFile(path: string): boolean {
  const base = path.replace(/\/+$/, "").split("/").pop() ?? "";

  return /^[^.].*\.[A-Za-z0-9]{1,8}$/.test(base);
}

/**
 * Confirms a cleanup that deletes files and folders for good: every path with
 * the host's fresh size, the total, and any reason the host refuses outright.
 */
export function DeletePathsDialog({
  confirmLabel,
  deleting = false,
  error,
  onCancel,
  onConfirm,
  preview,
}: DeletePathsDialogProps) {
  const titleId = useId();
  const refused = (preview?.refusals.length ?? 0) > 0;

  return (
    <Dialog
      onClose={onCancel}
      size="medium"
      title="Delete these files?"
      titleId={titleId}
    >
      <DialogBody className={styles.body}>
        {!preview && !error && (
          <div className={styles.measuring}>
            <Spinner aria-label="Measuring" size="sm" tone="muted" />
            <span>Measuring</span>
          </div>
        )}
        {refused && preview && (
          <CalloutCard
            leading={<WarningIcon size={14} />}
            title="Argus won't delete any of these"
            tone="error"
          >
            <ul className={styles.refusals}>
              {preview.refusals.map((r) => (
                <li key={`${r.path}:${r.reason}`}>
                  {r.path ? (
                    <>
                      <span className={styles.mono}>{r.path}</span> — {r.reason}
                    </>
                  ) : (
                    r.reason
                  )}
                </li>
              ))}
            </ul>
          </CalloutCard>
        )}
        {preview && (
          <>
            <ul className={styles.list}>
              {preview.entries.map((entry) => (
                <li className={styles.row} key={entry.path}>
                  <span className={styles.icon}>
                    {looksLikeFile(entry.path) ? (
                      <FileIcon size={13} />
                    ) : (
                      <FolderIcon size={13} />
                    )}
                  </span>
                  <span className={styles.path} title={entry.path}>
                    {entry.path}
                  </span>
                  <span
                    className={entry.bytes == null ? styles.gone : styles.size}
                  >
                    {entry.bytes == null
                      ? "Already gone"
                      : formatByteCount(entry.bytes)}
                  </span>
                </li>
              ))}
            </ul>
            <div className={styles.total}>
              Frees {formatByteCount(preview.total_bytes)}
            </div>
          </>
        )}
        <p className={styles.note}>
          Deleted permanently, not moved to the Trash.
        </p>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          disabled={!preview || refused || deleting}
          leading={
            deleting ? (
              <Spinner size="xs" tone="neutral" />
            ) : (
              <TrashIcon size={11} />
            )
          }
          variant="danger"
          onClick={onConfirm}
        >
          {confirmLabel}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
