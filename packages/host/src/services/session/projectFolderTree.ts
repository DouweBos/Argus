/** Pure helpers over the saved folder list, where `parent_id` makes a tree. */

import type { ProjectFolderRecord } from "./repoRootsStore";
import { PROJECT_FOLDER_MAX_DEPTH } from "@argus/remote-protocol";

type Folders = readonly Pick<ProjectFolderRecord, "id" | "parent_id">[];

export function parentOf(folders: Folders, id: string): string | null {
  return folders.find((f) => f.id === id)?.parent_id ?? null;
}

/** 1 for a top-level folder. */
export function depthOf(folders: Folders, id: string): number {
  let depth = 0;
  const seen = new Set<string>();
  for (let at: string | null = id; at !== null && !seen.has(at); ) {
    seen.add(at);
    depth += 1;
    at = parentOf(folders, at);
  }

  return depth;
}

/** Levels in the folder and its subfolders: 1 for a folder with none. */
export function heightOf(folders: Folders, id: string): number {
  const children = folders.filter((f) => f.parent_id === id);

  return 1 + Math.max(0, ...children.map((c) => heightOf(folders, c.id)));
}

/** Whether `id` is `ancestor` or somewhere inside it. */
export function isWithin(
  folders: Folders,
  id: string,
  ancestor: string,
): boolean {
  const seen = new Set<string>();
  for (let at: string | null = id; at !== null && !seen.has(at); ) {
    if (at === ancestor) {
      return true;
    }
    seen.add(at);
    at = parentOf(folders, at);
  }

  return false;
}

/** Throws when `id` can't go inside `parentId`: a cycle, or too deep. */
export function checkNesting(
  folders: Folders,
  id: string | null,
  parentId: string | null,
): void {
  if (parentId === null) {
    return;
  }
  if (id !== null && isWithin(folders, parentId, id)) {
    throw "A folder can't go inside itself";
  }
  const height = id === null ? 1 : heightOf(folders, id);
  if (depthOf(folders, parentId) + height > PROJECT_FOLDER_MAX_DEPTH) {
    throw `Folders nest at most ${PROJECT_FOLDER_MAX_DEPTH} deep`;
  }
}

/** Drop parents nobody lists and break any cycle, so a hand-edited file still loads. */
export function normalizeParents<T extends ProjectFolderRecord>(
  folders: T[],
): T[] {
  const ids = new Set(folders.map((f) => f.id));
  const out = folders.map((f) => ({
    ...f,
    parent_id: f.parent_id && ids.has(f.parent_id) ? f.parent_id : undefined,
  }));
  for (const folder of out) {
    if (folder.parent_id && isWithin(out, folder.parent_id, folder.id)) {
      folder.parent_id = undefined;
    }
  }

  return out;
}

/** The folder ids `used` sit in, with every folder above them. */
export function withAncestors(
  folders: Folders,
  used: Set<string>,
): Set<string> {
  const keep = new Set<string>();
  for (const id of used) {
    const seen = new Set<string>();
    for (let at: string | null = id; at !== null && !seen.has(at); ) {
      seen.add(at);
      keep.add(at);
      at = parentOf(folders, at);
    }
  }

  return keep;
}
