/**
 * The order projects are drawn in every client's sidebar: the open roots'
 * order, which a folder's members follow too. Host-owned like the folders.
 */

import { emitHostEvent } from "@argus/host/bus";
import { appState } from "../../state";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import { moveRepoRootBefore } from "./manager";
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

/** A folder just before `beforeId` among the folders, or last when it is null or gone. */
export function reorderProjectFolder(
  id: string,
  beforeId: string | null,
): void {
  const folders = loadPersistedProjectFolders();
  const moving = folders.find((f) => f.id === id);
  if (!moving) {
    throw "That folder no longer exists";
  }
  const rest = folders.filter((f) => f.id !== id);
  const at = beforeId === null ? -1 : rest.findIndex((f) => f.id === beforeId);
  rest.splice(at < 0 ? rest.length : at, 0, moving);
  if (rest.every((f, i) => f.id === folders[i].id)) {
    return;
  }
  persistProjectFolders(rest);
  emitHostEvent("project:folders");
  telemetryCapture("project_folder_action", { action: "folder_reordered" });
}
