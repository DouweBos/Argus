/**
 * Where something dragged over the sidebar lands. A project goes into a folder
 * through its header, or among the projects of a folder or the top level,
 * before the one whose upper half the pointer is over. A folder goes into
 * another through the middle of its header, or before or after it at its
 * edges; folders stay above the projects at every level.
 */

import {
  canNestFolder,
  folderParents,
  reorderFolders,
  type TreeFolder,
} from "@argus/client-core";

export type DropEdge = "after" | "before";

/** A project's block in the list being dragged over, top to bottom. */
export interface DropGroup {
  repoRoot: string;
  top: number;
  bottom: number;
}

export type SidebarDragged =
  | { kind: "project"; repoRoot: string; folderId: string | null }
  | { kind: "folder"; id: string };

export type SidebarDrop =
  /** Into a folder, last there. */
  | { kind: "into"; folderId: string }
  /** Among a list's projects; `before` null is last there. */
  | {
      kind: "project";
      folderId: string | null;
      before: string | null;
      line: { repoRoot: string; edge: DropEdge } | null;
    }
  /** Among `parentId`'s subfolders (null: the top level); `before` null is last. */
  | {
      kind: "folder";
      parentId: string | null;
      before: string | null;
      line: { folderId: string; edge: DropEdge };
    };

/** The share of a folder header's height at each edge that means beside it, not into it. */
const EDGE = 0.3;

/** A project over a list's projects (or, in a folder, the space above them). */
export function projectDropAt({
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
  // Above a folder's first project are its header and subfolders.
  if (folderId !== null && (groups.length === 0 || y < groups[0].top)) {
    return sameList ? null : { kind: "into", folderId };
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
    kind: "project",
    folderId,
    before,
    line: before
      ? { repoRoot: before, edge: "before" }
      : last
        ? { repoRoot: last.repoRoot, edge: "after" }
        : null,
  };
}

/** Over a folder's header: a project goes in; a folder goes in, or beside it at its edges. */
export function folderHeaderDropAt({
  folders,
  folderId,
  top,
  bottom,
  y,
  dragging,
}: {
  folders: readonly TreeFolder[];
  folderId: string;
  top: number;
  bottom: number;
  y: number;
  dragging: SidebarDragged;
}): SidebarDrop | null {
  if (dragging.kind === "project") {
    return dragging.folderId === folderId ? null : { kind: "into", folderId };
  }
  const edge = (bottom - top) * EDGE;
  const into = folderIntoDropAt(folders, dragging.id, folderId);
  if (into && y >= top + edge && y < bottom - edge) {
    return into;
  }

  return besideFolder(
    folders,
    dragging.id,
    folderId,
    y < (top + bottom) / 2 ? "before" : "after",
  );
}

/** A folder into `target`, last among its subfolders, when the host would take it. */
export function folderIntoDropAt(
  folders: readonly TreeFolder[],
  id: string,
  target: string,
): SidebarDrop | null {
  return canNestFolder(folders, id, target) &&
    reorderFolders(folders, id, target, null)
    ? { kind: "into", folderId: target }
    : null;
}

/** A folder over the top level's projects: last among the top-level folders. */
export function topLevelFolderDropAt(
  folders: readonly TreeFolder[],
  id: string,
): SidebarDrop | null {
  const parents = folderParents(folders);
  const last = folders.filter((f) => parents.get(f.id) === null).at(-1);
  if (!last || !reorderFolders(folders, id, null, null)) {
    return null;
  }

  return {
    kind: "folder",
    parentId: null,
    before: null,
    line: { folderId: last.id, edge: "after" },
  };
}

function besideFolder(
  folders: readonly TreeFolder[],
  id: string,
  target: string,
  edge: DropEdge,
): SidebarDrop | null {
  if (target === id) {
    return null;
  }
  const parents = folderParents(folders);
  const parentId = parents.get(target) ?? null;
  const siblings = folders.filter(
    (f) => f.id !== id && (parents.get(f.id) ?? null) === parentId,
  );
  const before =
    edge === "before"
      ? target
      : (siblings[siblings.findIndex((f) => f.id === target) + 1]?.id ?? null);
  if (
    !canNestFolder(folders, id, parentId) ||
    !reorderFolders(folders, id, parentId, before)
  ) {
    return null;
  }

  return { kind: "folder", parentId, before, line: { folderId: target, edge } };
}

/** The projects a list holds itself, not its subfolders', by their `data-drop-project`. */
export function dropGroupsIn(list: HTMLElement): DropGroup[] {
  const owner = list.matches("[data-drop-folder]") ? list : null;

  return Array.from(list.querySelectorAll<HTMLElement>("[data-drop-project]"))
    .filter((el) => el.closest("[data-drop-folder]") === owner)
    .map((el) => {
      const rect = el.getBoundingClientRect();

      return {
        repoRoot: el.dataset.dropProject ?? "",
        top: rect.top,
        bottom: rect.bottom,
      };
    });
}
