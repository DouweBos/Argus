import type { DiffFile, DiffHunk, DiffLine } from "../../lib/diff";
import { Fragment, type HTMLAttributes, type ReactNode } from "react";
import { FileIcon, PlusIcon } from "../../icons/Icons";
import { DiffStat } from "../DiffStat/DiffStat";
import styles from "./FileDiffCard.module.css";

const STATUS_LABEL: Record<DiffFile["status"], string> = {
  A: "Added",
  D: "Deleted",
  M: "Modified",
  R: "Renamed",
};

export interface FileDiffCardProps extends HTMLAttributes<HTMLElement> {
  file: DiffFile;
  /** Optional action node rendered in the header (stage toggle, view raw, …). */
  headerActions?: ReactNode;
  /** Optional per-hunk action node (stage chunk, discard chunk, …). */
  renderHunkActions?: (hunk: DiffHunk, index: number) => ReactNode;
  /** Makes each line's gutter a "Comment on this line" button. */
  onLineClick?: (line: DiffLine, hunk: DiffHunk) => void;
  /** Drawn under a line: its draft comments, or the form for one. */
  renderAfterLine?: (line: DiffLine, hunk: DiffHunk) => ReactNode;
}

/**
 * Read-only rendering primitive for a single unified-diff file.
 *
 * Takes a parsed `DiffFile` and produces a card with a file header
 * (path / status / +/- totals) and one block per hunk with per-line
 * +/- colouring. Optional `headerActions` / `renderHunkActions` let
 * callers inject interactive overlays (stage/unstage buttons in the
 * session view) without this component knowing about them.
 *
 * Consumers who need a side-effecting file-diff (stage/unstage/discard)
 * should compose this primitive with their own action slot — keeping the
 * pure renderer here and the mutation logic at the call site.
 */
export function FileDiffCard({
  file,
  headerActions,
  renderHunkActions,
  onLineClick,
  renderAfterLine,
  className,
  ...rest
}: FileDiffCardProps) {
  const displayPath = file.newPath || file.oldPath;
  const additions = file.hunks.reduce(
    (n, h) => n + h.lines.filter((l) => l.type === "add").length,
    0,
  );
  const deletions = file.hunks.reduce(
    (n, h) => n + h.lines.filter((l) => l.type === "remove").length,
    0,
  );

  return (
    <article
      className={[styles.card, className ?? ""].filter(Boolean).join(" ")}
      {...rest}
    >
      <header className={styles.header}>
        <FileIcon size={13} className={styles.icon} />
        <span className={styles.path} title={displayPath}>
          {displayPath}
        </span>
        <span
          className={styles.status}
          data-status={file.status}
          title={STATUS_LABEL[file.status]}
        >
          {STATUS_LABEL[file.status]}
        </span>
        <DiffStat added={additions} removed={deletions} />
        {headerActions && <div className={styles.actions}>{headerActions}</div>}
      </header>

      {file.hunks.length === 0 ? (
        <p className={styles.empty}>
          No textual diff — binary or metadata-only change.
        </p>
      ) : (
        <div className={styles.body}>
          {file.hunks.map((hunk, i) => (
            <HunkBlock
              key={i}
              hunk={hunk}
              actions={renderHunkActions?.(hunk, i)}
              onLineClick={onLineClick}
              renderAfterLine={renderAfterLine}
            />
          ))}
        </div>
      )}
    </article>
  );
}

interface HunkBlockProps {
  actions?: ReactNode;
  hunk: DiffHunk;
  onLineClick?: (line: DiffLine, hunk: DiffHunk) => void;
  renderAfterLine?: (line: DiffLine, hunk: DiffHunk) => ReactNode;
}

function HunkBlock({
  hunk,
  actions,
  onLineClick,
  renderAfterLine,
}: HunkBlockProps) {
  return (
    <section className={styles.hunk}>
      <div className={styles.hunkHead}>
        <span className={styles.hunkHeader}>{hunk.header}</span>
        {actions && <div className={styles.hunkActions}>{actions}</div>}
      </div>
      {hunk.lines.map((line, li) => {
        if (line.type === "no-newline") {
          return (
            <div key={li} className={`${styles.line} ${styles.noNewline}`}>
              <span className={styles.gutter}>
                <span className={styles.num} />
                <span className={styles.num} />
              </span>
              <span className={styles.text}>↵ No newline at end of file</span>
            </div>
          );
        }

        let cls = styles.line;
        let prefix = " ";
        if (line.type === "add") {
          cls = `${styles.line} ${styles.add}`;
          prefix = "+";
        } else if (line.type === "remove") {
          cls = `${styles.line} ${styles.remove}`;
          prefix = "-";
        }

        const numbers = (
          <>
            <span className={styles.num}>{line.oldNum ?? ""}</span>
            <span className={styles.num}>{line.newNum ?? ""}</span>
          </>
        );

        return (
          <Fragment key={li}>
            <div className={cls}>
              {onLineClick ? (
                <button
                  type="button"
                  className={`${styles.gutter} ${styles.gutterButton}`}
                  title="Comment on this line"
                  aria-label={`Comment on line ${line.newNum ?? line.oldNum ?? ""}`}
                  onClick={() => onLineClick(line, hunk)}
                >
                  <PlusIcon size={10} className={styles.commentMark} />
                  {numbers}
                </button>
              ) : (
                <span className={styles.gutter}>{numbers}</span>
              )}
              <span className={styles.text}>
                {prefix}
                {line.content || " "}
              </span>
            </div>
            {renderAfterLine?.(line, hunk)}
          </Fragment>
        );
      })}
    </section>
  );
}
