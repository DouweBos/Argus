/**
 * A pull request's conversation: comment cards and commit rows on one rail,
 * a New divider, and the composer above them.
 */

import { type ReactNode, useRef, useState } from "react";
import { CommitIcon, CopyIcon, EllipsisIcon } from "../../icons/Icons";
import { Avatar } from "../Avatar/Avatar";
import { Badge, type BadgeTone } from "../Badge/Badge";
import { Button } from "../Button/Button";
import {
  ContextMenu,
  type ContextMenuItem,
  type ContextMenuPosition,
} from "../ContextMenu/ContextMenu";
import { TextArea } from "../Input/Input";
import { SegmentedControl } from "../SegmentedControl/SegmentedControl";
import styles from "./PullRequestConversation.module.css";

/** The rail every entry hangs on; children are `PullRequestRailItem`s. */
export function PullRequestRail({ children }: { children: ReactNode }) {
  return <ol className={styles.rail}>{children}</ol>;
}

export function PullRequestRailItem({
  id,
  children,
}: {
  /** The DOM id the cells and Activity scroll to. */
  id?: string;
  children: ReactNode;
}) {
  return (
    <li id={id} className={styles.railItem}>
      {children}
    </li>
  );
}

/** Sits above the first entry newer than the viewer's last look. */
export function PullRequestNewDivider({ id }: { id?: string }) {
  return (
    <li id={id} className={styles.newDivider} role="separator">
      <span>New</span>
    </li>
  );
}

function MenuButton({ items }: { items: ContextMenuItem[] }) {
  const anchor = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState<ContextMenuPosition | null>(null);

  return (
    <>
      <button
        ref={anchor}
        type="button"
        className={styles.iconButton}
        title="More"
        aria-label="More"
        aria-haspopup="menu"
        onClick={() => {
          const rect = anchor.current?.getBoundingClientRect();
          setMenu(rect ? { x: rect.right - 200, y: rect.bottom + 4 } : null);
        }}
      >
        <EllipsisIcon size={14} />
      </button>
      {menu && (
        <ContextMenu
          position={menu}
          width={200}
          triggerRef={anchor}
          items={items}
          onClose={() => setMenu(null)}
        />
      )}
    </>
  );
}

export interface PullRequestInlineRow {
  id: string;
  /** `src/app.ts:42`; null when the code host didn't say. */
  location: string | null;
  firstLine: string;
  resolved: boolean;
  onView?: () => void;
}

export interface PullRequestCommentCardProps {
  author: string | null;
  avatarUrl?: string | null;
  age: string;
  /** The commenter opened the pull request. */
  isAuthor?: boolean;
  /** A review's verdict. */
  verdict?: { label: string; tone: BadgeTone } | null;
  /** Copy link, Quote reply, View on GitHub. */
  menu?: ContextMenuItem[];
  /** The body; null for a review that only gave a verdict. */
  children?: ReactNode;
  /** Reactions, under the body. */
  footer?: ReactNode;
  inline?: PullRequestInlineRow[];
}

/** One comment or review, in full: never folded, bots included. */
export function PullRequestCommentCard({
  author,
  avatarUrl,
  age,
  isAuthor = false,
  verdict,
  menu,
  children,
  footer,
  inline = [],
}: PullRequestCommentCardProps) {
  return (
    <article className={styles.card}>
      <header className={styles.strip}>
        <Avatar name={author ?? "?"} src={avatarUrl} size={20} />
        <strong className={styles.author}>{author ?? "Someone"}</strong>
        <span className={styles.age}>{age}</span>
        {isAuthor && (
          <Badge tone="neutral" size="tag">
            Author
          </Badge>
        )}
        {verdict && (
          <Badge tone={verdict.tone} size="tag">
            {verdict.label}
          </Badge>
        )}
        <span className={styles.spacer} />
        {menu && menu.length > 0 && <MenuButton items={menu} />}
      </header>
      {children != null && children !== false && (
        <div className={styles.body}>{children}</div>
      )}
      {inline.length > 0 && (
        <ul className={styles.inline}>
          {inline.map((row) => (
            <li key={row.id} className={styles.inlineRow}>
              {row.location && (
                <code className={styles.location}>{row.location}</code>
              )}
              <span className={styles.firstLine}>{row.firstLine}</span>
              {row.resolved && (
                <Badge tone="neutral" size="tag">
                  Resolved
                </Badge>
              )}
              {row.onView && (
                <Button variant="ghost" size="sm" onClick={row.onView}>
                  View
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {footer && <footer className={styles.footer}>{footer}</footer>}
    </article>
  );
}

export interface PullRequestCommitView {
  id: string;
  subject: string;
  author: string | null;
  avatarUrl?: string | null;
  age: string;
  shortOid: string;
  onCopy?: () => void;
  onOpen?: () => void;
}

/** Consecutive commits as rows on the rail itself, not cards. */
export function PullRequestCommitRun({
  commits,
}: {
  commits: PullRequestCommitView[];
}) {
  return (
    <ul className={styles.commits}>
      {commits.map((c) => (
        <li key={c.id} className={styles.commit}>
          <span className={styles.commitIcon}>
            <CommitIcon size={14} />
          </span>
          <Avatar name={c.author ?? "?"} src={c.avatarUrl} size={16} />
          {c.onOpen ? (
            <button
              type="button"
              className={styles.subjectLink}
              title={c.subject}
              onClick={c.onOpen}
            >
              {c.subject}
            </button>
          ) : (
            <span className={styles.subject} title={c.subject}>
              {c.subject}
            </span>
          )}
          <span className={styles.age}>{c.age}</span>
          <code className={styles.sha}>{c.shortOid}</code>
          {c.onCopy && (
            <button
              type="button"
              className={styles.iconButton}
              title="Copy SHA"
              aria-label="Copy SHA"
              onClick={c.onCopy}
            >
              <CopyIcon size={12} />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

export interface PullRequestComposerProps {
  draft: string;
  onDraftChange: (draft: string) => void;
  /** Draws the Preview tab. */
  renderPreview: (markdown: string) => ReactNode;
  onComment: () => void;
  /** The secondary action beside it: "Close pull request" while open, or Cancel. */
  closeLabel?: string;
  onClose?: () => void;
  busy?: boolean;
  /** "Comment" by default; "Save" when it edits the description. */
  submitLabel?: string;
  busyLabel?: string;
  placeholder?: string;
  /** A description may be saved empty; a comment can't. */
  allowEmpty?: boolean;
  rows?: number;
}

/** Write / Preview, a markdown field, then Comment and, while open, Close. */
export function PullRequestComposer({
  draft,
  onDraftChange,
  renderPreview,
  onComment,
  closeLabel,
  onClose,
  busy = false,
  submitLabel = "Comment",
  busyLabel = "Posting",
  placeholder = "Leave a comment",
  allowEmpty = false,
  rows = 4,
}: PullRequestComposerProps) {
  const [mode, setMode] = useState<"preview" | "write">("write");
  const empty = !draft.trim();
  const blocked = empty && !allowEmpty;

  return (
    <div className={styles.composer}>
      <SegmentedControl
        aria-label="Composer mode"
        value={mode}
        onChange={setMode}
        options={[
          { value: "write", label: "Write" },
          { value: "preview", label: "Preview" },
        ]}
      />
      {mode === "write" ? (
        <TextArea
          value={draft}
          rows={rows}
          placeholder={placeholder}
          disabled={busy}
          onChange={(e) => onDraftChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !blocked) {
              e.preventDefault();
              onComment();
            }
          }}
        />
      ) : (
        <div className={styles.preview}>
          {empty ? (
            <span className={styles.age}>Nothing to preview</span>
          ) : (
            renderPreview(draft)
          )}
        </div>
      )}
      <div className={styles.composerActions}>
        {onClose && closeLabel && (
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={onClose}
          >
            {closeLabel}
          </Button>
        )}
        <Button
          variant="primary"
          size="sm"
          disabled={busy || blocked}
          onClick={onComment}
        >
          {busy ? busyLabel : submitLabel}
        </Button>
      </div>
    </div>
  );
}
