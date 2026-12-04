/**
 * Reset a worktree folder so nothing from its last session reaches the next:
 * tracked changes, untracked files and ignored files all go, except ignored
 * paths the project declared as keepable build caches.
 */

import fs from "node:fs";
import path from "node:path";
import { git } from "./git";

/** The worktree's private git dir (`<repo>/.git/worktrees/<name>`), or null. */
export function worktreeGitDir(worktreePath: string): string | null {
  try {
    const gitFile = fs.readFileSync(path.join(worktreePath, ".git"), "utf8");
    if (!gitFile.startsWith("gitdir: ")) {
      return null;
    }
    const dir = gitFile.slice("gitdir: ".length).trim();

    return path.resolve(worktreePath, dir);
  } catch {
    return null;
  }
}

const IN_PROGRESS = [
  "rebase-merge",
  "rebase-apply",
  "MERGE_HEAD",
  "CHERRY_PICK_HEAD",
  "REVERT_HEAD",
  "BISECT_LOG",
];

/** A half-finished rebase or merge can't be reset safely; such a folder is removed, not reused. */
export function hasOperationInProgress(worktreePath: string): boolean {
  const gitDir = worktreeGitDir(worktreePath);
  if (!gitDir) {
    return true;
  }

  return IN_PROGRESS.some((name) => fs.existsSync(path.join(gitDir, name)));
}

/** History and per-worktree config the last session left in git's own dir. */
const SESSION_GIT_STATE = [
  "logs/HEAD",
  "ORIG_HEAD",
  "AUTO_MERGE",
  "config.worktree",
];

export function clearSessionGitState(worktreePath: string): void {
  const gitDir = worktreeGitDir(worktreePath);
  if (!gitDir) {
    return;
  }
  for (const rel of SESSION_GIT_STATE) {
    fs.rmSync(path.join(gitDir, rel), { force: true });
  }
}

export async function scrubWorktree(
  worktreePath: string,
  keep: string[],
): Promise<void> {
  await git(worktreePath, ["reset", "--hard", "--quiet"]);
  // Untracked, not ignored: always removed, keep globs don't apply.
  await git(worktreePath, ["clean", "-ffd", "--quiet"]);
  // Only ignored files remain untracked now; keep the declared caches.
  await git(worktreePath, [
    "clean",
    "-ffdx",
    "--quiet",
    ...keep.flatMap((glob) => ["-e", glob]),
  ]);
  if (fs.existsSync(path.join(worktreePath, ".gitmodules"))) {
    await git(worktreePath, [
      "submodule",
      "foreach",
      "--recursive",
      "--quiet",
      "git reset --hard --quiet && git clean -ffdx --quiet",
    ]);
  }
}
