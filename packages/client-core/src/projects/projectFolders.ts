/**
 * The sidebar's folder tree: folders nest through `parent_id`, each level
 * listing its subfolders first, then its projects, both in the host's order.
 * Mirrors the host's rules, so drops and menu items it would refuse aren't offered.
 */

import type { PROJECT_FOLDER_MAX_DEPTH } from "@argus/remote-protocol";

/** The host's deepest folder level, copied so clients ship no zod; the type keeps them equal. */
export const FOLDER_MAX_DEPTH: typeof PROJECT_FOLDER_MAX_DEPTH = 4;

export interface FolderMember {
  /** Absent at the top level and from hosts without folders. */
  folder_id?: string | null;
}

export interface TreeFolder {
  id: string;
  /** Absent or null at the top level. */
  parent_id?: string | null;
}

export interface ProjectFolderNode<P, F> {
  folder: F;
  /** 1 at the top level. */
  depth: number;
  folders: ProjectFolderNode<P, F>[];
  projects: P[];
  /** Projects in it and every subfolder. */
  total: number;
}

export interface ProjectFolderTree<P, F> {
  folders: ProjectFolderNode<P, F>[];
  topLevel: P[];
}

export interface GroupProjectsOptions<P> {
  /**
   * Narrows the list, e.g. to search hits. While it's set, a folder shows
   * only when something in its subtree does.
   */
  visible?: (project: P) => boolean;
}

/** Each folder's parent; an unknown parent or a cycle puts it at the top level. */
export function folderParents(
  folders: readonly TreeFolder[] | null | undefined,
): Map<string, string | null> {
  const list = folders ?? [];
  const ids = new Set(list.map((f) => f.id));
  const parents = new Map<string, string | null>(
    list.map((f) => [
      f.id,
      f.parent_id && ids.has(f.parent_id) ? f.parent_id : null,
    ]),
  );
  for (const folder of list) {
    const parent = parents.get(folder.id) ?? null;
    if (parent !== null && chain(parents, parent).includes(folder.id)) {
      parents.set(folder.id, null);
    }
  }

  return parents;
}

/** `id`, then every folder above it. */
function chain(parents: Map<string, string | null>, id: string): string[] {
  const out: string[] = [];
  for (let at: string | null = id; at !== null && !out.includes(at); ) {
    out.push(at);
    at = parents.get(at) ?? null;
  }

  return out;
}

export function folderParentId(
  folders: readonly TreeFolder[] | null | undefined,
  id: string,
): string | null {
  return folderParents(folders).get(id) ?? null;
}

/** 1 for a top-level folder, 0 for one the list doesn't name. */
export function folderDepth(
  folders: readonly TreeFolder[] | null | undefined,
  id: string,
): number {
  const parents = folderParents(folders);

  return parents.has(id) ? chain(parents, id).length : 0;
}

/** Levels in the folder and its subfolders: 1 for a folder with none. */
export function folderHeight(
  folders: readonly TreeFolder[] | null | undefined,
  id: string,
): number {
  const parents = folderParents(folders);
  const height = (at: string, seen: Set<string>): number => {
    seen.add(at);
    const children = [...parents].filter(
      ([child, parent]) => parent === at && !seen.has(child),
    );

    return 1 + Math.max(0, ...children.map(([child]) => height(child, seen)));
  };

  return height(id, new Set());
}

/** Whether `id` is `ancestor` or somewhere inside it. */
export function isFolderWithin(
  folders: readonly TreeFolder[] | null | undefined,
  id: string,
  ancestor: string,
): boolean {
  return chain(folderParents(folders), id).includes(ancestor);
}

/**
 * Whether folder `id` (null: a new one) may go inside `parentId` (null: the
 * top level): not into itself or a subfolder, and no deeper than the host allows.
 */
export function canNestFolder(
  folders: readonly TreeFolder[] | null | undefined,
  id: string | null,
  parentId: string | null,
): boolean {
  if (parentId === null) {
    return true;
  }
  if (!folderParents(folders).has(parentId)) {
    return false;
  }
  if (id !== null && isFolderWithin(folders, parentId, id)) {
    return false;
  }
  const height = id === null ? 1 : folderHeight(folders, id);

  return folderDepth(folders, parentId) + height <= FOLDER_MAX_DEPTH;
}

/**
 * The host's folder move, applied locally: into `parentId` just before
 * `beforeId` when that is one of its subfolders, else last there. Null when
 * nothing would change; the nesting rules are `canNestFolder`'s.
 */
export function reorderFolders<F extends TreeFolder>(
  folders: readonly F[],
  id: string,
  parentId: string | null,
  beforeId: string | null,
): F[] | null {
  const moving = folders.find((f) => f.id === id);
  if (!moving) {
    return null;
  }
  const parents = folderParents(folders);
  const rest = folders.filter((f) => f.id !== id);
  const at = rest.findIndex(
    (f) => f.id === beforeId && (parents.get(f.id) ?? null) === parentId,
  );
  const moved = { ...moving, parent_id: parentId };
  const next =
    at < 0
      ? [...rest, moved]
      : [...rest.slice(0, at), moved, ...rest.slice(at)];
  if ((parents.get(id) ?? null) === parentId) {
    const order = (list: readonly F[]) =>
      list
        .filter((f) => (parents.get(f.id) ?? null) === parentId)
        .map((f) => f.id)
        .join();
    if (order(next) === order(folders)) {
      return null;
    }
  }

  return next;
}

/** The folders once `id` is deleted: its subfolders move up into its place. */
export function withoutFolder<F extends TreeFolder>(
  folders: readonly F[],
  id: string,
): F[] {
  const parents = folderParents(folders);
  const parentId = parents.get(id) ?? null;

  return folders.flatMap((f) => {
    if (f.id === id) {
      return folders
        .filter((c) => parents.get(c.id) === id)
        .map((c) => ({ ...c, parent_id: parentId }));
    }

    return parents.get(f.id) === id ? [] : [f];
  });
}

/** Every folder depth-first, each before its subfolders, with its depth. */
export function flattenFolders<F extends TreeFolder>(
  folders: readonly F[] | null | undefined,
): { folder: F; depth: number }[] {
  const parents = folderParents(folders);
  const out: { folder: F; depth: number }[] = [];
  const walk = (parentId: string | null, depth: number) => {
    for (const folder of folders ?? []) {
      if ((parents.get(folder.id) ?? null) === parentId) {
        out.push({ folder, depth });
        walk(folder.id, depth + 1);
      }
    }
  };
  walk(null, 1);

  return out;
}

export function projectFolderTree<P extends FolderMember, F extends TreeFolder>(
  projects: readonly P[],
  folders: readonly F[] | null | undefined,
  { visible }: GroupProjectsOptions<P> = {},
): ProjectFolderTree<P, F> {
  const parents = folderParents(folders);
  const members = new Map<string, P[]>();
  const topLevel: P[] = [];
  for (const project of projects) {
    if (visible && !visible(project)) {
      continue;
    }
    // A folder this list doesn't name (deleted meanwhile) leaves it at the top.
    const id = project.folder_id;
    if (id && parents.has(id)) {
      members.set(id, [...(members.get(id) ?? []), project]);
    } else {
      topLevel.push(project);
    }
  }
  const build = (
    parentId: string | null,
    depth: number,
  ): ProjectFolderNode<P, F>[] =>
    (folders ?? []).flatMap((folder) => {
      if ((parents.get(folder.id) ?? null) !== parentId) {
        return [];
      }
      const sub = build(folder.id, depth + 1);
      const own = members.get(folder.id) ?? [];
      const total = own.length + sub.reduce((n, s) => n + s.total, 0);
      if (visible && total === 0) {
        return [];
      }

      return [{ folder, depth, folders: sub, projects: own, total }];
    });

  return { folders: build(null, 1), topLevel };
}
