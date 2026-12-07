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

import fs from "node:fs";
import path from "node:path";
import { warn } from "@argus/host/logger";
import { argusHomeDir } from "../../lib/argusHome";

/** 1: roots only. 2: adds `folders`. */
const SCHEMA_VERSION = 2;

export interface ProjectFolderRecord {
  id: string;
  name: string;
  /** Members in the order they were moved in. */
  repo_roots: string[];
}

interface RepoRootsFile {
  folders?: ProjectFolderRecord[];
  roots: string[];
  version: number;
}

interface RepoRootsState {
  folders: ProjectFolderRecord[];
  roots: string[];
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
    return { roots: [], folders: [] };
  }

  let parsed: RepoRootsFile;
  try {
    parsed = JSON.parse(raw) as RepoRootsFile;
  } catch (e) {
    warn("Failed to parse repo-roots.json:", e);

    return { roots: [], folders: [] };
  }

  const known = parsed.version === 1 || parsed.version === SCHEMA_VERSION;
  if (!known || !Array.isArray(parsed.roots)) {
    return { roots: [], folders: [] };
  }

  const roots = parsed.roots.filter(
    (r) => typeof r === "string" && r.length > 0,
  );
  const folders = (Array.isArray(parsed.folders) ? parsed.folders : [])
    .filter(isFolder)
    .map((f) => ({
      id: f.id,
      name: f.name,
      repo_roots: f.repo_roots.filter((r) => typeof r === "string"),
    }));

  return { roots, folders };
}

function writeState(state: RepoRootsState): void {
  const file: RepoRootsFile = {
    version: SCHEMA_VERSION,
    roots: [...new Set(state.roots)],
    folders: state.folders,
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
