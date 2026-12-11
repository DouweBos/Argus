/**
 * The repo roots this host has open, and the folders grouping them in the
 * sidebar, persisted to `~/.argus/repo-roots.json`.
 *
 * `appState.repoRoots` used to live only in memory, filled by whichever client
 * called `add_repo_root`. That works for a desktop — its renderer replays its
 * own saved list at boot — but a headless server has no renderer, so it came
 * back from every restart with an empty sidebar for every client attached to
 * it. Persisting here makes the host the source of truth, which is what
 * `state_hydrate` already assumes when it prefills a newly attached client.
 *
 * Leaf-level on purpose: `manager.ts` imports this, never the other way round.
 */

import { ProjectColor, ProjectFolderIcon } from "@argus/remote-protocol";
import fs from "node:fs";
import path from "node:path";
import { warn } from "@argus/host/logger";
import { argusHomeDir } from "../../lib/argusHome";
import { normalizeParents } from "./projectFolderTree";

/**
 * 1: roots only. 2: adds `folders`. Folder looks, `colors` and a folder's
 * `parent_id` are optional additions an older version 2 reader ignores (it
 * shows nested folders flat), so they don't bump it.
 */
const SCHEMA_VERSION = 2;

export interface ProjectFolderRecord {
  id: string;
  name: string;
  color?: ProjectColor | null;
  icon?: ProjectFolderIcon | null;
  /** The folder it sits in; absent at the top level. */
  parent_id?: string | null;
  /** Members in the order they were moved in. */
  repo_roots: string[];
}

interface RepoRootsFile {
  /** A project's picked badge colour, by repo root. */
  colors?: Record<string, string>;
  folders?: ProjectFolderRecord[];
  roots: string[];
  version: number;
}

interface RepoRootsState {
  colors: Record<string, ProjectColor>;
  folders: ProjectFolderRecord[];
  roots: string[];
}

const EMPTY: RepoRootsState = { roots: [], folders: [], colors: {} };

function colorOf(value: unknown): ProjectColor | undefined {
  const parsed = ProjectColor.safeParse(value);

  return parsed.success ? parsed.data : undefined;
}

function iconOf(value: unknown): ProjectFolderIcon | undefined {
  const parsed = ProjectFolderIcon.safeParse(value);

  return parsed.success ? parsed.data : undefined;
}

function filePath(): string {
  return path.join(argusHomeDir(), "repo-roots.json");
}

function isFolder(value: unknown): value is ProjectFolderRecord {
  const f = value as ProjectFolderRecord;

  return (
    typeof f === "object" &&
    f !== null &&
    typeof f.id === "string" &&
    typeof f.name === "string" &&
    Array.isArray(f.repo_roots)
  );
}

function readState(): RepoRootsState {
  let raw: string;
  try {
    raw = fs.readFileSync(filePath(), "utf8");
  } catch {
    return { ...EMPTY };
  }

  let parsed: RepoRootsFile;
  try {
    parsed = JSON.parse(raw) as RepoRootsFile;
  } catch (e) {
    warn("Failed to parse repo-roots.json:", e);

    return { ...EMPTY };
  }

  const known = parsed.version === 1 || parsed.version === SCHEMA_VERSION;
  if (!known || !Array.isArray(parsed.roots)) {
    return { ...EMPTY };
  }

  const roots = parsed.roots.filter(
    (r) => typeof r === "string" && r.length > 0,
  );
  const folders = normalizeParents(
    (Array.isArray(parsed.folders) ? parsed.folders : [])
      .filter(isFolder)
      .map((f) => ({
        id: f.id,
        name: f.name,
        color: colorOf(f.color),
        icon: iconOf(f.icon),
        parent_id: typeof f.parent_id === "string" ? f.parent_id : undefined,
        repo_roots: f.repo_roots.filter((r) => typeof r === "string"),
      })),
  );
  const colors: Record<string, ProjectColor> = {};
  for (const [root, value] of Object.entries(parsed.colors ?? {})) {
    const color = colorOf(value);
    if (color) {
      colors[root] = color;
    }
  }

  return { roots, folders, colors };
}

function writeState(state: RepoRootsState): void {
  const file: RepoRootsFile = {
    version: SCHEMA_VERSION,
    roots: [...new Set(state.roots)],
    folders: state.folders,
    colors: state.colors,
  };

  try {
    const target = filePath();
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const tmp = `${target}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(file, null, 2), "utf8");
    fs.renameSync(tmp, target);
  } catch (e) {
    warn("Failed to write repo-roots.json:", e);
  }
}

/** Roots saved by a previous run. Empty on a first launch or a bad file. */
export function loadPersistedRepoRoots(): string[] {
  return readState().roots;
}

/** Overwrite the saved list, keeping the folders. Failures are logged, never thrown. */
export function persistRepoRoots(roots: Iterable<string>): void {
  writeState({ ...readState(), roots: [...roots] });
}

/** Saved folders, in sidebar order. Empty for a version 1 file. */
export function loadPersistedProjectFolders(): ProjectFolderRecord[] {
  return readState().folders;
}

/** Overwrite the saved folders, keeping the roots. */
export function persistProjectFolders(folders: ProjectFolderRecord[]): void {
  writeState({ ...readState(), folders });
}

/** Badge colours the user picked, by repo root; unlisted projects use the hash. */
export function loadPersistedProjectColors(): Record<string, ProjectColor> {
  return readState().colors;
}

/** Overwrite the saved badge colours, keeping the roots and folders. */
export function persistProjectColors(
  colors: Record<string, ProjectColor>,
): void {
  writeState({ ...readState(), colors });
}
