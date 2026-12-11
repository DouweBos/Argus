/**
 * Where a project dragged over the sidebar lands: into a folder through its
 * header, or among the projects of a folder or the top level, before the one
 * whose upper half the pointer is over. A dragged folder lands among the
 * folders only, which always sit above the loose projects.
 */

/** A project's block in the list being dragged over, top to bottom. */
export interface DropGroup {
  repoRoot: string;
  top: number;
  bottom: number;
}

export type SidebarDrop =
  /** Onto a folder's header: in, last. */
  | { kind: "folder"; folderId: string }
  /** Among a list's projects; `before` null is last there. */
  | {
      kind: "insert";
      folderId: string | null;
      before: string | null;
      line: { repoRoot: string; edge: "after" | "before" } | null;
    };

export function sidebarDropAt({
  folderId,
  groups,
  y,
  dragging,
}: {
  /** The list dragged over: a folder, or null for the top level. */
  folderId: string | null;
  groups: DropGroup[];
  y: number;
  dragging: { repoRoot: string; folderId: string | null };
}): SidebarDrop | null {
  const sameList = dragging.folderId === folderId;
  // Above a folder's first project is its header (or it shows none).
  if (folderId !== null && (groups.length === 0 || y < groups[0].top)) {
    return sameList ? null : { kind: "folder", folderId };
  }
  const index = groups.findIndex((g) => y < (g.top + g.bottom) / 2);
  const at = index < 0 ? groups.length : index;
  const from = groups.findIndex((g) => g.repoRoot === dragging.repoRoot);
  // Just above or below itself: it wouldn't move.
  if (sameList && from >= 0 && (at === from || at === from + 1)) {
    return null;
  }
  const before = at < groups.length ? groups[at].repoRoot : null;
  const last = groups[groups.length - 1];

  return {
    kind: "insert",
    folderId,
    before,
    line: before
      ? { repoRoot: before, edge: "before" }
      : last
        ? { repoRoot: last.repoRoot, edge: "after" }
        : null,
  };
}

/** The project blocks a list holds, read off the DOM by their `data-drop-project`. */
export function dropGroupsIn(list: HTMLElement): DropGroup[] {
  return Array.from(
    list.querySelectorAll<HTMLElement>("[data-drop-project]"),
  ).map((el) => {
    const rect = el.getBoundingClientRect();

    return {
      repoRoot: el.dataset.dropProject ?? "",
      top: rect.top,
      bottom: rect.bottom,
    };
  });
}

/** A folder's block among its sibling folders, top to bottom. */
export interface FolderBlock {
  folderId: string;
  top: number;
  bottom: number;
}

/** Before `before` among the folders, or last when null. */
export interface FolderDrop {
  before: string | null;
  line: { folderId: string; edge: "after" | "before" };
}

export function folderDropAt({
  blocks,
  y,
  dragging,
}: {
  blocks: FolderBlock[];
  y: number;
  dragging: string;
}): FolderDrop | null {
  const index = blocks.findIndex((b) => y < (b.top + b.bottom) / 2);
  const at = index < 0 ? blocks.length : index;
  const from = blocks.findIndex((b) => b.folderId === dragging);
  // Just above or below itself: it wouldn't move.
  if (from < 0 || at === from || at === from + 1) {
    return null;
  }
  const before = at < blocks.length ? blocks[at].folderId : null;

  return {
    before,
    line: before
      ? { folderId: before, edge: "before" }
      : { folderId: blocks[blocks.length - 1].folderId, edge: "after" },
  };
}

/** The folders beside `el` (a folder, or the top level), by their `data-drop-folder`. */
export function siblingFolderBlocks(el: HTMLElement): FolderBlock[] {
  const parent = el.parentElement;
  if (!parent) {
    return [];
  }

  return Array.from(
    parent.querySelectorAll<HTMLElement>(":scope > [data-drop-folder]"),
  ).map((block) => {
    const rect = block.getBoundingClientRect();

    return {
      folderId: block.dataset.dropFolder ?? "",
      top: rect.top,
      bottom: rect.bottom,
    };
  });
}
