import type {
  TeammateAvatar as TeammateLook,
  TeammateColor,
} from "@argus/remote-protocol";
import { Fragment, useEffect, useRef } from "react";
import { TeammateAvatar } from "../TeammateAvatar/TeammateAvatar";
import styles from "./FileMentionPicker.module.css";

/** A teammate row's face: picking it inserts `@handle`. */
export interface MentionPickerTeammate {
  handle: string;
  name: string;
  color: TeammateColor;
  avatar: TeammateLook;
}

/**
 * One row in the picker. Owned here so consumers don't need to depend on
 * agent-internal types — the shared picker is the canonical source of
 * this shape.
 */
export interface MentionPickerItem {
  /** Display name (filename, directory name or teammate name). */
  display: string;
  /** Secondary hint text (parent path in search mode, `@handle` for a teammate). */
  hint?: string;
  /** Whether this entry is a directory. */
  isDir: boolean;
  /** Special "link this directory" action row. Optional — picker callers
   *  that don't have an agent context to link to can simply omit it. */
  isLinkAction?: boolean;
  /** Set on a teammate row; teammates lead the list, above the files. */
  teammate?: MentionPickerTeammate;
}

/** "Files" above the first file row that follows teammates, where a new section starts. */
export function mentionSectionTitle(
  items: MentionPickerItem[],
  index: number,
): string | null {
  return index > 0 && !items[index]?.teammate && items[index - 1]?.teammate
    ? "Files"
    : null;
}

function rowKey(item: MentionPickerItem): string {
  if (item.teammate) {
    return `@${item.teammate.handle}`;
  }

  return item.isLinkAction ? "__link__" : `${item.hint ?? ""}/${item.display}`;
}

function RowContent({ item }: { item: MentionPickerItem }) {
  if (item.teammate) {
    return (
      <>
        <TeammateAvatar
          avatar={item.teammate.avatar}
          className={styles.teammateAvatar}
          color={item.teammate.color}
          name={item.teammate.name}
          size={16}
        />
        <span className={styles.teammateName}>{item.display}</span>
        {item.hint && <span className={styles.filePath}>{item.hint}</span>}
      </>
    );
  }
  if (item.isLinkAction) {
    return (
      <>
        <span className={styles.linkLabel}>Link directory</span>
        <span className={styles.linkPath}>{item.display}</span>
      </>
    );
  }

  return (
    <>
      {item.isDir && <span className={styles.dirSlash}>/</span>}
      <span className={styles.fileName}>{item.display}</span>
      {item.hint && <span className={styles.filePath}>{item.hint}</span>}
      {item.isDir && !item.hint && (
        <span className={styles.dirIndicator}>&rsaquo;</span>
      )}
    </>
  );
}

interface FileMentionPickerProps {
  headerText: string;
  items: MentionPickerItem[];
  onSelect: (index: number) => void;
  onSelectedIndexChange: (index: number) => void;
  /**
   * Where to anchor the popup relative to its parent input. Defaults to
   * `"above"` to match ChatInput's bottom-of-screen layout. Forms inside
   * dialogs typically want `"below"`.
   */
  placement?: "above" | "below";
  selectedIndex: number;
}

export function FileMentionPicker({
  items,
  headerText,
  selectedIndex,
  placement = "above",
  onSelectedIndexChange,
  onSelect,
}: FileMentionPickerProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  // Scroll selected item into view
  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const selected = container.querySelector<HTMLElement>(
      `[data-mention-index="${selectedIndex}"]`,
    );
    selected?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex]);

  if (items.length === 0) {
    return (
      <div
        ref={containerRef}
        className={`${styles.picker} ${placement === "below" ? styles.placementBelow : ""}`}
      >
        <div className={styles.header}>{headerText}</div>
        <div className={styles.empty}>No matching files</div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`${styles.picker} ${placement === "below" ? styles.placementBelow : ""}`}
    >
      <div className={styles.header}>{headerText}</div>
      {items.map((item, i) => {
        const section = mentionSectionTitle(items, i);

        return (
          <Fragment key={rowKey(item)}>
            {section && <div className={styles.section}>{section}</div>}
            <button
              data-mention-index={i}
              className={`${styles.item} ${i === selectedIndex ? styles.itemActive : ""} ${item.isLinkAction ? styles.itemLink : ""}`}
              onMouseDown={(e) => {
                e.preventDefault();
                onSelect(i);
              }}
              onMouseEnter={() => onSelectedIndexChange(i)}
            >
              <RowContent item={item} />
            </button>
          </Fragment>
        );
      })}
    </div>
  );
}
