/**
 * Xcode DerivedData whose workspace was an Argus worktree that no longer
 * exists. Other tools' and the user's own DerivedData is never touched.
 */

import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export function derivedDataDir(): string {
  return (
    process.env.ARGUS_DERIVED_DATA_DIR ??
    path.join(os.homedir(), "Library/Developer/Xcode/DerivedData")
  );
}

async function workspacePath(dir: string): Promise<string | null> {
  const plist = path.join(dir, "info.plist");
  if (!fs.existsSync(plist)) {
    return null;
  }
  try {
    const { stdout } = await execFileAsync("plutil", [
      "-extract",
      "WorkspacePath",
      "raw",
      "-o",
      "-",
      plist,
    ]);
    const value = stdout.trim();

    return value || null;
  } catch {
    return null;
  }
}

function inside(root: string, target: string): boolean {
  const rel = path.relative(root, target);

  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

export interface OrphanDerivedData {
  dir: string;
  workspace: string;
}

/** DerivedData folders whose workspace sat under one of `roots` and is gone. */
export async function orphanDerivedData(
  roots: string[],
): Promise<OrphanDerivedData[]> {
  const base = derivedDataDir();
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(base, { withFileTypes: true });
  } catch {
    return [];
  }
  const out: OrphanDerivedData[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name === "ModuleCache.noindex") {
      continue;
    }
    const dir = path.join(base, entry.name);
    const workspace = await workspacePath(dir);
    if (
      workspace &&
      roots.some((root) => inside(root, workspace)) &&
      !fs.existsSync(workspace)
    ) {
      out.push({ dir, workspace });
    }
  }

  return out;
}
