/**
 * The order projects are drawn in every client's sidebar: the open roots'
 * order, which a folder's members follow too. Host-owned like the folders.
 */

import { emitHostEvent } from "@argus/host/bus";
import { appState } from "../../state";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import { moveRepoRootBefore } from "./manager";
import { checkNesting } from "./projectFolderTree";
import { projectFolderIndex } from "./projectFolders";
import {
  loadPersistedProjectFolders,
  persistProjectFolders,
} from "./repoRootsStore";

/**
 * Into `folderId` (null: the top level), just before `beforeRepoRoot`, or last
 * there when it is null or not one of that folder's projects.
 */
export function reorderProject(
  repoRoot: string,
  folderId: string | null,
  beforeRepoRoot: string | null,
): void {
  const folders = loadPersistedProjectFolders();
  const to = folderId === null ? null : folders.find((f) => f.id === folderId);
  if (to === undefined) {
    throw "That folder no longer exists";
  }
  const folderOf = projectFolderIndex();
  const fromId = folderOf.get(repoRoot) ?? null;
  const before =
    beforeRepoRoot !== null &&
    beforeRepoRoot !== repoRoot &&
    (folderOf.get(beforeRepoRoot) ?? null) === folderId
      ? beforeRepoRoot
      : null;

  moveRepoRootBefore(repoRoot, before);
  const order = [...appState.repoRoots];
  const rank = (root: string) => {
    const i = order.indexOf(root);

    return i < 0 ? order.length : i;
  };
  for (const folder of folders) {
    folder.repo_roots = folder.repo_roots.filter((r) => r !== repoRoot);
  }
  if (to) {
    to.repo_roots = [...to.repo_roots, repoRoot].sort(
      (a, b) => rank(a) - rank(b),
    );
  }
  persistProjectFolders(folders);
  emitHostEvent("project:folders");
  telemetryCapture("project_folder_action", {
    action: fromId === folderId ? "project_reordered" : "project_moved",
    to: to ? "folder" : "top_level",
  });
}

/**
 * A folder into `parentId` (null: the top level), just before `beforeId` when
 * that is one of its folders, else last there.
 */
export function reorderProjectFolder(
  id: string,
  parentId: string | null,
  beforeId: string | null,
): void {
  const folders = loadPersistedProjectFolders();
  const moving = folders.find((f) => f.id === id);
  if (
    !moving ||
    (parentId !== null && !folders.some((f) => f.id === parentId))
  ) {
    throw "That folder no longer exists";
  }
  checkNesting(folders, id, parentId);
  const fromId = moving.parent_id ?? null;
  const rest = folders.filter((f) => f.id !== id);
  const at =
    beforeId === null
      ? -1
      : rest.findIndex(
          (f) => f.id === beforeId && (f.parent_id ?? null) === parentId,
        );
  const moved = { ...moving, parent_id: parentId ?? undefined };
  rest.splice(at < 0 ? rest.length : at, 0, moved);
  const siblings = (list: typeof folders) =>
    list.filter((f) => (f.parent_id ?? null) === parentId).map((f) => f.id);
  if (
    fromId === parentId &&
    siblings(rest).join() === siblings(folders).join()
  ) {
    return;
  }
  persistProjectFolders(rest);
  emitHostEvent("project:folders");
  if (fromId === parentId) {
    telemetryCapture("project_folder_action", { action: "folder_reordered" });
  } else {
    telemetryCapture("project_folder_action", {
      action: "folder_moved",
      to: parentId === null ? "top_level" : "folder",
    });
  }
}
