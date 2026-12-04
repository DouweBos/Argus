/**
 * A project's declared disposable output (`disk_cleanup.disposable`) inside
 * one of its worktree folders. Only untracked or ignored paths qualify, never
 * through a symlink, never outside the folder.
 */

import type { DisposableRule } from "../session/models";
import fg from "fast-glob";
import fs from "node:fs";
import path from "node:path";
import { git } from "../session/git";

const DAY_MS = 24 * 60 * 60 * 1000;
const LS_FILES_CHUNK = 200;

/** A pattern that could reach outside the folder or into `.git` is dropped. */
export function isSafeGlob(glob: string): boolean {
  const parts = glob.split(/[\\/]/);

  return (
    glob.length > 0 &&
    !path.isAbsolute(glob) &&
    !glob.startsWith("!") &&
    !parts.includes("..") &&
    !parts.includes(".git")
  );
}

/** Drops matches nested inside another match, so nothing is counted twice. */
export function outermost(paths: string[]): string[] {
  const sorted = [...new Set(paths)].sort();
  const out: string[] = [];
  for (const p of sorted) {
    const last = out[out.length - 1];
    if (last === undefined || !p.startsWith(`${last}/`)) {
      out.push(p);
    }
  }

  return out;
}

async function trackedUnder(dir: string, rels: string[]): Promise<string[]> {
  const tracked: string[] = [];
  for (let i = 0; i < rels.length; i += LS_FILES_CHUNK) {
    const chunk = rels.slice(i, i + LS_FILES_CHUNK);
    const out = await git(dir, ["ls-files", "-z", "--", ...chunk]);
    tracked.push(...out.split("\0").filter(Boolean));
  }

  return tracked;
}

/** Relative paths in `dir` the rules let go, outermost first. */
export async function disposableMatches(
  dir: string,
  rules: DisposableRule[],
  now = Date.now(),
): Promise<string[]> {
  const matches: string[] = [];
  for (const rule of rules) {
    if (!isSafeGlob(rule.glob)) {
      continue;
    }
    const found = await fg(rule.glob, {
      cwd: dir,
      dot: true,
      onlyFiles: false,
      followSymbolicLinks: false,
      ignore: [".git", ".git/**", "**/.git", "**/.git/**"],
      suppressErrors: true,
    });
    for (const rel of found) {
      const clean = rel.replace(/\/$/, "");
      let stat: fs.Stats;
      try {
        stat = fs.lstatSync(path.join(dir, clean));
      } catch {
        continue;
      }
      const days = rule.older_than_days ?? 0;
      if (days > 0 && now - stat.mtimeMs < days * DAY_MS) {
        continue;
      }
      matches.push(clean);
    }
  }
  const candidates = outermost(matches);
  if (candidates.length === 0) {
    return [];
  }
  const tracked = await trackedUnder(dir, candidates);

  return candidates.filter(
    (rel) => !tracked.some((t) => t === rel || t.startsWith(`${rel}/`)),
  );
}
