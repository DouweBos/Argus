/**
 * A pull request's words: the description card, a body's blocks (markdown and
 * collapsed `<details>`), and the reactions row under them.
 */

import { type ReactNode, useRef, useState } from "react";
import { SmileIcon } from "../../icons/Icons";
import {
  ContextMenu,
  type ContextMenuPosition,
} from "../ContextMenu/ContextMenu";
import styles from "./PullRequestText.module.css";

export interface PullRequestTextBlock {
  kind: "details" | "markdown";
  summary: string | null;
  markdown: string;
}

/**
 * The body as the code host renders it: HTML comments already gone, each
 * `<details>` a collapsed disclosure. `renderMarkdown` draws the text, so the
 * app decides what an `argus://` link becomes.
 */
export function PullRequestTextBlocks({
  blocks,
  renderMarkdown,
}: {
  blocks: PullRequestTextBlock[];
  renderMarkdown: (markdown: string) => ReactNode;
}) {
  return (
    <div className={styles.blocks}>
      {blocks.map((block, i) =>
        block.kind === "details" ? (
          <details key={i} className={styles.details}>
            <summary className={styles.summary}>
              {block.summary ? renderMarkdown(block.summary) : "Details"}
            </summary>
            <div className={styles.detailsBody}>
              {renderMarkdown(block.markdown)}
            </div>
          </details>
        ) : (
          <div key={i}>{renderMarkdown(block.markdown)}</div>
        ),
      )}
    </div>
  );
}

export interface PullRequestReactionView {
  /** The code host's name for it (`THUMBS_UP`). */
  content: string;
  emoji: string;
  count: number;
  /** The viewer is one of `count`. */
  mine: boolean;
}

export interface PullRequestReactionChoice {
  content: string;
  emoji: string;
  /** "thumbs up", for screen readers. */
  label: string;
}

/**
 * Each emoji with its count, highlighted when it includes yours, and a smiley
 * that opens the picker. Without `onToggle` the counts are read-only.
 */
export function PullRequestReactions({
  reactions,
  choices,
  onToggle,
}: {
  reactions: PullRequestReactionView[];
  choices: PullRequestReactionChoice[];
  onToggle?: (content: string) => void;
}) {
  const anchor = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState<ContextMenuPosition | null>(null);
  if (reactions.length === 0 && !onToggle) {
    return null;
  }
  const mine = new Set(reactions.filter((r) => r.mine).map((r) => r.content));

  return (
    <div className={styles.reactions}>
      {onToggle && (
        <button
          ref={anchor}
          type="button"
          className={styles.picker}
          title="Add a reaction"
          aria-label="Add a reaction"
          aria-haspopup="menu"
          onClick={() => {
            const rect = anchor.current?.getBoundingClientRect();
            setMenu(rect ? { x: rect.left, y: rect.bottom + 4 } : null);
          }}
        >
          <SmileIcon size={14} />
        </button>
      )}
      {reactions.map((r) => (
        <button
          key={r.content}
          type="button"
          className={`${styles.reaction} ${r.mine ? styles.mine : ""}`}
          disabled={!onToggle}
          aria-pressed={r.mine}
          aria-label={`${r.emoji} ${r.count}${r.mine ? ", including yours" : ""}`}
          onClick={() => onToggle?.(r.content)}
        >
          <span>{r.emoji}</span>
          <span className={styles.count}>{r.count}</span>
        </button>
      ))}
      {menu && onToggle && (
        <ContextMenu
          position={menu}
          width={180}
          triggerRef={anchor}
          onClose={() => setMenu(null)}
          items={choices.map((c) => ({
            label: c.label,
            icon: <span className={styles.menuEmoji}>{c.emoji}</span>,
            selected: mine.has(c.content),
            onClick: () => onToggle(c.content),
          }))}
        />
      )}
    </div>
  );
}

/**
 * The description: a header strip ("Last edited by …", the Edit action on its
 * trailing edge), the full body, then reactions. Never folded.
 */
export function PullRequestDescriptionCard({
  meta,
  trailing,
  children,
  footer,
}: {
  /** "douwe opened this 3 weeks ago · Last edited by maya 2 days ago". */
  meta: ReactNode;
  /** Edit, when the client can edit the body. */
  trailing?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <article className={styles.card}>
      <header className={styles.strip}>
        <span className={styles.stripText}>{meta}</span>
        {trailing}
      </header>
      <div className={styles.body}>{children}</div>
      {footer && <footer className={styles.footer}>{footer}</footer>}
    </article>
  );
}
