/**
 * Paused sessions, per project: `<argusHome>/projects/<key>/paused-sessions.json`.
 * The record is the only copy of a paused session (it has no folder for the
 * path-keyed index), and doubles as the journal that makes a pause or resume
 * cut short by a crash end up one way or the other.
 */

import type { SessionMeta } from "../metadata";
import fs from "node:fs";
import path from "node:path";
import { warn } from "@argus/host/logger";
import { projectDataDir } from "../metadata";

const SCHEMA_VERSION = 1;

export type PausedState = "paused" | "pausing" | "resuming";

export interface PausedRecord {
  id: string;
  state: PausedState;
  /** Epoch ms the pause started. */
  paused_at: number;
  /** The folder it had; a pause that stopped short is judged by it. */
  former_path: string;
  branch: string;
  /** The remote and ref the branch tracks, e.g. `origin` + `refs/heads/feature`. */
  upstream_remote: string;
  upstream_merge: string;
  /** Its commit when paused. */
  head: string;
  /** Set once a resume has a folder for it. */
  resume_path?: string;
  /** Why the last pause or resume failed. */
  error?: string;
  /** Everything the index held for it, restored on resume. */
  meta: SessionMeta;
}

interface PausedFile {
  version: number;
  sessions: PausedRecord[];
}

function filePath(repoRoot: string): string {
  return path.join(projectDataDir(repoRoot), "paused-sessions.json");
}

export function loadPausedRecords(repoRoot: string): PausedRecord[] {
  let raw: string;
  try {
    raw = fs.readFileSync(filePath(repoRoot), "utf8");
  } catch {
    return [];
  }
  try {
    const file = JSON.parse(raw) as PausedFile;

    return file.version === SCHEMA_VERSION && Array.isArray(file.sessions)
      ? file.sessions
      : [];
  } catch (e) {
    warn("Couldn't read paused sessions:", e);

    return [];
  }
}

function save(repoRoot: string, sessions: PausedRecord[]): void {
  const target = filePath(repoRoot);
  const tmp = `${target}.tmp`;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(
    tmp,
    JSON.stringify({ version: SCHEMA_VERSION, sessions }, null, 2),
  );
  fs.renameSync(tmp, target);
}

export function pausedRecord(
  repoRoot: string,
  id: string,
): PausedRecord | undefined {
  return loadPausedRecords(repoRoot).find((r) => r.id === id);
}

export function putPausedRecord(repoRoot: string, record: PausedRecord): void {
  save(repoRoot, [
    ...loadPausedRecords(repoRoot).filter((r) => r.id !== record.id),
    record,
  ]);
}

export function dropPausedRecord(repoRoot: string, id: string): void {
  const records = loadPausedRecords(repoRoot);
  if (records.some((r) => r.id === id)) {
    save(
      repoRoot,
      records.filter((r) => r.id !== id),
    );
  }
}

/** Where a paused session points: inside Argus's own data, never a folder that exists. */
export function pausedSessionPath(repoRoot: string, id: string): string {
  return path.join(projectDataDir(repoRoot), "paused", id);
}
