import type { ProjectColor, ProjectFolderIcon } from "@argus/remote-protocol";
import {
  Children,
  type DragEvent,
  type HTMLAttributes,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  EllipsisIcon,
  FolderOutlineIcon,
} from "../../icons/Icons";
import { FlatIconButton } from "../FlatIconButton/FlatIconButton";
import { folderIconComponent } from "../ProjectLookPicker/folderIcons";
import tints from "../ProjectLookPicker/projectTint.module.css";
import styles from "./AppSidebar.module.css";

export interface AppSidebarFolderProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  "color" | "onContextMenu" | "onDragEnd" | "onDragStart"
> {
  name: string;
  /** Tints its icon; unset keeps it neutral. */
  color?: ProjectColor | null;
  /** Replaces the plain folder icon. */
  icon?: ProjectFolderIcon | null;
  /** How many projects it holds, its subfolders' included, trailing the name. */
  count: number;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  /** A project or folder dragged over it would go inside: highlighted. */
  dropTarget?: boolean;
  /** The `…` button on hover; the caller opens its menu at the given point. */
  onMenu?: (position: { x: number; y: number }) => void;
  /** Right-click on the header. */
  onContextMenu?: (event: MouseEvent<HTMLDivElement>) => void;
  /** Makes the header draggable, to sort it among the folders. */
  onDragStart?: (event: DragEvent<HTMLDivElement>) => void;
  onDragEnd?: (event: DragEvent<HTMLDivElement>) => void;
  /** It's the folder being dragged: dimmed in place. */
  dragging?: boolean;
  /** A dragged folder would land above or below it: an insertion line on that edge. */
  dropIndicator?: "after" | "before";
  /** Said in place of its contents while it's open and empty, e.g. "Drag a project here". */
  emptyHint?: string;
  /** Its subfolders, then its projects' groups, indented one step under the header. */
  children?: ReactNode;
}

/**
 * A sidebar folder: a header that folds, with a folder icon, its name and
 * count, and what it holds indented beneath. Folders nest by passing one as
 * another's child, each level one indent further. Drag handlers go on the
 * whole block; the header (`data-folder-header`) is the drag handle.
 */
export function AppSidebarFolder({
  name,
  color,
  icon,
  count,
  collapsed,
  onToggleCollapsed,
  dropTarget,
  onMenu,
  onContextMenu,
  emptyHint,
  onDragStart,
  onDragEnd,
  dragging,
  dropIndicator,
  children,
  className,
  ...rest
}: AppSidebarFolderProps) {
  const Glyph = folderIconComponent(icon) ?? FolderOutlineIcon;
  const filled = Children.toArray(children).length > 0;
  const toggleOnKey = (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onToggleCollapsed();
    }
  };

  return (
    <div
      className={[styles.folder, className].filter(Boolean).join(" ")}
      data-dragging={dragging || undefined}
      data-drop-indicator={dropIndicator}
      data-drop-target={dropTarget || undefined}
      role="group"
      {...rest}
    >
      <div
        aria-expanded={!collapsed}
        aria-label={`${name}, ${count} ${count === 1 ? "project" : "projects"}`}
        className={[styles.row, styles.folderHeader].join(" ")}
        data-folder-header=""
        draggable={onDragStart ? true : undefined}
        role="button"
        tabIndex={0}
        onClick={onToggleCollapsed}
        onContextMenu={onContextMenu}
        onDragEnd={onDragEnd}
        onDragStart={onDragStart}
        onKeyDown={toggleOnKey}
      >
        <span className={styles.lead}>
          <Glyph
            className={[styles.folderIcon, color ? tints[color] : ""].join(" ")}
            data-tinted={color ? "" : undefined}
            size={14}
          />
          <span aria-hidden className={styles.folderChevron}>
            {collapsed ? (
              <ChevronRightIcon size={10} />
            ) : (
              <ChevronDownIcon size={10} />
            )}
          </span>
        </span>
        <span className={styles.folderName}>{name}</span>
        <span className={styles.spacer} />
        <span
          className={styles.folderCount}
          data-hover-hide={onMenu ? "" : undefined}
        >
          {count}
        </span>
        {onMenu && (
          <FlatIconButton
            className={styles.hoverAction}
            icon={<EllipsisIcon size={11} />}
            label={`${name} actions`}
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              const rect = e.currentTarget.getBoundingClientRect();
              onMenu({ x: rect.left, y: rect.bottom + 4 });
            }}
          />
        )}
      </div>
      {!collapsed && (filled || emptyHint) && (
        <div className={styles.folderChildren}>
          {filled ? (
            children
          ) : (
            <span className={styles.folderEmpty}>{emptyHint}</span>
          )}
        </div>
      )}
    </div>
  );
}

export interface AppSidebarDropAreaProps extends HTMLAttributes<HTMLDivElement> {
  /** A project is dragged over it. */
  active?: boolean;
  /** Said when it holds nothing, so there's still somewhere to drop. */
  hint?: string;
}

/** The sidebar's top level as a drop target: dropping here takes a project out of its folder. */
export function AppSidebarDropArea({
  active,
  hint,
  children,
  className,
  ...rest
}: AppSidebarDropAreaProps) {
  const empty =
    children == null || (Array.isArray(children) && children.length === 0);

  return (
    <div
      className={[styles.dropArea, className].filter(Boolean).join(" ")}
      data-drop-target={active || undefined}
      {...rest}
    >
      {empty && hint ? (
        <span className={styles.folderEmpty}>{hint}</span>
      ) : (
        children
      )}
    </div>
  );
}
