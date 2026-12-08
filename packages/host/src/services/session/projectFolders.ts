/**
 * Folders grouping projects in every client's sidebar. Host-owned like the
 * project list, so every client attached to this host sees the same grouping;
 * whether a folder is collapsed is each device's own view preference.
 */

import type { ProjectColor, ProjectFolderIcon } from "@argus/remote-protocol";
import crypto from "node:crypto";
import { emitHostEvent } from "@argus/host/bus";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import {
  loadPersistedProjectColors,
  loadPersistedProjectFolders,
  persistProjectColors,
  persistProjectFolders,
  type ProjectFolderRecord,
} from "./repoRootsStore";

export interface ProjectFolder {
  id: string;
  name: string;
  color?: ProjectColor | null;
  icon?: ProjectFolderIcon | null;
}

export type ProjectFolderEntry = ProjectFolderRecord;

function changed(folders: ProjectFolderRecord[]): void {
  persistProjectFolders(folders);
  emitHostEvent("project:folders");
}

function cleanName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) {
    throw "A folder needs a name";
  }

  return trimmed.slice(0, 100);
}

function find(folders: ProjectFolderRecord[], id: string): ProjectFolderRecord {
  const folder = folders.find((f) => f.id === id);
  if (!folder) {
    throw "That folder no longer exists";
  }

  return folder;
}

function countBucket(n: number): "0" | "1" | "2-5" | "6+" {
  if (n <= 1) {
    return n <= 0 ? "0" : "1";
  }

  return n <= 5 ? "2-5" : "6+";
}

/** Every folder in sidebar order, with its members. */
export function listProjectFolders(): ProjectFolderEntry[] {
  return loadPersistedProjectFolders();
}

/** The folder each grouped project is in, by repo root. */
export function projectFolderIndex(): Map<string, string> {
  const index = new Map<string, string>();
  for (const folder of loadPersistedProjectFolders()) {
    for (const root of folder.repo_roots) {
      index.set(root, folder.id);
    }
  }

  return index;
}

export function createProjectFolder(name: string): ProjectFolder {
  const folders = loadPersistedProjectFolders();
  const folder = { id: crypto.randomUUID(), name: cleanName(name) };
  changed([...folders, { ...folder, repo_roots: [] }]);
  telemetryCapture("project_folder_action", { action: "created" });

  return folder;
}

export function renameProjectFolder(id: string, name: string): void {
  const folders = loadPersistedProjectFolders();
  find(folders, id).name = cleanName(name);
  changed(folders);
  telemetryCapture("project_folder_action", { action: "renamed" });
}

/** Its projects go back to the top level; none is ever removed. */
export function deleteProjectFolder(id: string): void {
  const folders = loadPersistedProjectFolders();
  const folder = find(folders, id);
  changed(folders.filter((f) => f.id !== id));
  telemetryCapture("project_folder_action", {
    action: "deleted",
    project_bucket: countBucket(folder.repo_roots.length),
  });
}

/** Into a folder, at the end of it; `null` back to the top level. */
export function moveProjectToFolder(
  repoRoot: string,
  folderId: string | null,
): void {
  const folders = loadPersistedProjectFolders();
  const from = folders.find((f) => f.repo_roots.includes(repoRoot));
  if ((from?.id ?? null) === folderId) {
    return;
  }
  const to = folderId === null ? null : find(folders, folderId);
  if (from) {
    from.repo_roots = from.repo_roots.filter((r) => r !== repoRoot);
  }
  to?.repo_roots.push(repoRoot);
  changed(folders);
  telemetryCapture("project_folder_action", {
    action: "project_moved",
    to: to ? "folder" : "top_level",
  });
}

/** A folder's colour and icon; null keeps the default look. */
export function setProjectFolderAppearance(
  id: string,
  color: ProjectColor | null,
  icon: ProjectFolderIcon | null,
): void {
  const folders = loadPersistedProjectFolders();
  const folder = find(folders, id);
  const colorChanged = (folder.color ?? null) !== color;
  const iconChanged = (folder.icon ?? null) !== icon;
  if (!colorChanged && !iconChanged) {
    return;
  }
  folder.color = color ?? undefined;
  folder.icon = icon ?? undefined;
  changed(folders);
  let which: "both" | "color" | "icon" = colorChanged ? "color" : "icon";
  if (colorChanged && iconChanged) {
    which = "both";
  }
  telemetryCapture("project_folder_appearance_changed", {
    changed: which,
    color: color ?? "none",
    icon: icon ?? "none",
  });
}

/** Badge colours the user picked, by repo root. */
export function projectColors(): Record<string, ProjectColor> {
  return loadPersistedProjectColors();
}

/** A project's badge colour; null goes back to the hash of its path. */
export function setProjectColor(
  repoRoot: string,
  color: ProjectColor | null,
): void {
  const colors = new Map(Object.entries(loadPersistedProjectColors()));
  if ((colors.get(repoRoot) ?? null) === color) {
    return;
  }
  if (color) {
    colors.set(repoRoot, color);
  } else {
    colors.delete(repoRoot);
  }
  persistProjectColors(Object.fromEntries(colors));
  emitHostEvent("project:folders");
  telemetryCapture("project_color_changed", { color: color ?? "automatic" });
}

/** A project left the host's list: drop it from its folder and its colour, quietly. */
export function forgetProjectInFolders(repoRoot: string): void {
  const colors = new Map(Object.entries(loadPersistedProjectColors()));
  if (colors.delete(repoRoot)) {
    persistProjectColors(Object.fromEntries(colors));
  }
  const folders = loadPersistedProjectFolders();
  const from = folders.find((f) => f.repo_roots.includes(repoRoot));
  if (!from) {
    return;
  }
  from.repo_roots = from.repo_roots.filter((r) => r !== repoRoot);
  changed(folders);
}
