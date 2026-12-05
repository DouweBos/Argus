/**
 * Low-level git CLI utilities and worktree directory helpers.
 */

import type { WorktreePurpose } from "./worktreeLocationCore";
import { canonicalPath } from "@argus/host-kit";
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { warn } from "@argus/host/logger";
import { GitError, classifyGitStderr } from "./gitError";
import { isOnMissingVolume } from "./volumeAvailability";
import { liveWorktreeRoots, resolveWorktreeRoot } from "./worktreeLocation";

const execFileAsync = promisify(execFile);

// ---------------------------------------------------------------------------
// Worktree directory helpers
// ---------------------------------------------------------------------------

/**
 * The directory that holds all worktrees for a given repo.
 *
 * ```
 * repo  = /home/user/Projects/MyApp
 * root  = /home/user/.argus/worktrees/MyApp-argus-worktrees
 * ```
 *
 * Configurable — see `worktreeLocation.ts` for the cascade. Worktrees created
 * before a location change stay where they are, so anything that *searches*
 * for worktrees must use `worktreeRootsForRepo`, not this.
 */
export function worktreesRoot(
  repoRoot: string,
  purpose: WorktreePurpose = "user",
): string {
  return resolveWorktreeRoot(repoRoot, purpose).root;
}

/**
 * Sanitise a branch name so it is safe to use as a directory component.
 * Replaces characters that are invalid in path components with underscores.
 */
export function branchToDir(branch: string): string {
  return branch.replace(/[/\\:*?"<>| ]/g, "_");
}

/**
 * Convert a session title to a valid git branch name (slug).
 *
 * Git branch names cannot contain spaces or characters like ~ ^ : ? * [ \.
 * Produces a lowercase, hyphen-separated slug suitable for `git worktree add -b`.
 */
export function titleToBranchSlug(title: string): string {
  const mapped = title
    .trim()
    .split("")
    .map((c) => {
      if (c === " " || c === "\t") {
        return "-";
      }
      if (
        c === "~" ||
        c === "^" ||
        c === ":" ||
        c === "?" ||
        c === "*" ||
        c === "[" ||
        c === "\\" ||
        c === "@" ||
        c === "{" ||
        c === '"' ||
        c === "<" ||
        c === ">" ||
        c === "|"
      ) {
        return "_";
      }
      if (/[a-zA-Z0-9\-_/]/.test(c)) {
        return c;
      }

      return "-";
    })
    .join("");

  // Collapse multiple hyphens/underscores, trim from ends, lowercase.
  const parts = mapped.split(/[-_]+/).filter((s) => s.length > 0);
  const slug = parts
    .join("-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .replace(/^-+/, "")
    .toLowerCase();

  return slug.length === 0
    ? "session"
    : truncateSlug(slug, MAX_BRANCH_SLUG_LENGTH);
}

/**
 * Maximum length for a generated branch slug. Git itself allows very long
 * refs, but filesystems impose a 255-byte limit on path components — and
 * git creates `<branch>.lock` files under `.git/refs/heads/`, which fails
 * with `File name too long` well before that limit when the branch name
 * approaches it. Keep slugs compact so they're readable and safe.
 */
const MAX_BRANCH_SLUG_LENGTH = 50;

/**
 * Truncate a slug to `max` characters, preferring to cut at a hyphen so we
 * don't slice mid-word. Strips trailing separators.
 */
function truncateSlug(slug: string, max: number): string {
  if (slug.length <= max) {
    return slug;
  }
  const head = slug.slice(0, max);
  const lastHyphen = head.lastIndexOf("-");
  const cut = lastHyphen > max / 2 ? head.slice(0, lastHyphen) : head;

  return cut.replace(/[-_]+$/g, "") || slug.slice(0, max);
}

// ---------------------------------------------------------------------------
// Git helpers (shell out to `git`)
// ---------------------------------------------------------------------------

/**
 * Run a `git` command in `cwd`, capturing stdout + stderr.
 *
 * Returns stdout on success; throws a typed `GitError` (classified from
 * stderr) on non-zero exit.
 */
export async function git(
  cwd: string,
  args: string[],
  opts?: { env?: Record<string, string> },
): Promise<string> {
  // `--no-optional-locks` prevents read-only commands (diff, status, log) from
  // taking `.git/index.lock` to refresh the index. Without it, two concurrent
  // reads — or a read racing a stage/commit — fail with "Another git process
  // is holding the index lock". Equivalent to `GIT_OPTIONAL_LOCKS=0`.
  const finalArgs = ["--no-optional-locks", ...args];
  try {
    // Node defaults to 1 MB, which a large `diff` or `log` blows past with
    // ENOBUFS. Matches the ceiling the blob and merge paths already use.
    const { stdout } = await execFileAsync("git", finalArgs, {
      cwd,
      maxBuffer: 50 * 1024 * 1024,
      ...(opts?.env ? { env: { ...process.env, ...opts.env } } : {}),
    });

    return stdout;
  } catch (err: unknown) {
    // execFile rejects with an object that has stdout/stderr when the process
    // exits with a non-zero code.
    const e = err as {
      code?: string;
      stdout?: string;
      stderr?: string;
      message?: string;
    };
    // Overflowing maxBuffer rejects with no stderr, so it would otherwise land
    // as a generic failure and read as "the diff is broken" rather than "too big".
    if (e.code === "ENOBUFS") {
      throw new GitError(
        "output-too-large",
        `git ${args[0] ?? ""} produced more output than Argus can read at once`,
        { recovery: "Narrow the range, or view the change file by file." },
      );
    }
    const stdout = e.stdout ?? "";
    const stderr = e.stderr ?? "";
    const combined =
      stderr || stdout || e.message || `git ${args.join(" ")} failed`;
    throw classifyGitStderr(combined, { op: args[0] ?? "" });
  }
}

// ---------------------------------------------------------------------------
// Repair orphaned worktrees
// ---------------------------------------------------------------------------

/**
 * Reconcile git's worktree metadata with the managed worktrees directory:
 *
 * 1. `git worktree prune` — drop metadata for worktrees whose directory is
 *    gone (e.g. external tools deleting `.claude/worktrees/<name>` by hand).
 * 2. `git worktree repair` — re-register directories that exist on disk with
 *    a valid `.git` file but are not known to git, fixing the case where the
 *    back-reference was removed but the working directory was left intact.
 */
async function hasDisconnectedWorktree(repoRoot: string): Promise<boolean> {
  if (isOnMissingVolume(repoRoot)) {
    return true;
  }

  let raw: string;
  try {
    raw = await git(repoRoot, ["worktree", "list", "--porcelain"]);
  } catch {
    // Can't tell — assume the worst rather than prune blind.
    return true;
  }

  return raw
    .split("\n")
    .filter((line) => line.startsWith("worktree "))
    .map((line) => line.slice("worktree ".length).trim())
    .some(isOnMissingVolume);
}

/** A path from git's output in this OS's spelling: git writes `C:/…` on Windows. */
export function fromGitPath(p: string): string {
  return path.resolve(p.trim());
}

/** The worktrees git lists, spelled like `canonicalPath`: git writes `C:/…` on Windows and resolves symlinks. */
export function listedWorktrees(porcelain: string): string[] {
  return porcelain
    .split("\n")
    .filter((line) => line.startsWith("worktree "))
    .map((line) => canonicalPath(line.slice("worktree ".length).trim()));
}

/**
 * `git worktree add` that survives a failing post-checkout hook. By the time a
 * hook runs the worktree is registered and checked out, so its exit code alone
 * must not throw the worktree away.
 */
export async function addWorktree(
  repoRoot: string,
  worktreePath: string,
  args: string[],
): Promise<void> {
  try {
    await git(repoRoot, ["worktree", "add", ...args]);
  } catch (e) {
    const listed = await git(repoRoot, [
      "worktree",
      "list",
      "--porcelain",
    ]).catch(() => "");
    const registered = listedWorktrees(listed).includes(
      canonicalPath(worktreePath),
    );
    if (!registered || !fs.existsSync(path.join(worktreePath, ".git"))) {
      throw e;
    }
    warn(
      `git worktree add succeeded for ${worktreePath} but exited with an error (likely a hook): ${String(e)}`,
    );
  }
}

/**
 * `git worktree remove` that finishes the job when git gives up. Git bails with
 * "Directory not empty" if anything writes into the worktree mid-removal, and
 * by then it has dropped its own record, so only a plain delete can recover.
 */
export async function removeWorktree(
  repoRoot: string,
  worktreePath: string,
): Promise<void> {
  if (!worktreePath) {
    return;
  }
  const listed = await git(repoRoot, ["worktree", "list", "--porcelain"]).catch(
    () => "",
  );
  const registered = listedWorktrees(listed).includes(
    canonicalPath(worktreePath),
  );
  if (registered) {
    try {
      await git(repoRoot, ["worktree", "remove", "--force", worktreePath]);
    } catch (e) {
      warn(
        `git worktree remove failed for ${worktreePath}, deleting the directory directly: ${String(e)}`,
      );
    }
  }
  // Retries ride out a process that is still writing as it shuts down.
  await fs.promises.rm(worktreePath, {
    recursive: true,
    force: true,
    maxRetries: 5,
    retryDelay: 200,
  });
  // Prune is repo-wide: it would also drop every worktree on an unplugged drive.
  if (!(await hasDisconnectedWorktree(repoRoot))) {
    await git(repoRoot, ["worktree", "prune"]);
  }
}

export async function repairOrphanedWorktrees(repoRoot: string): Promise<void> {
  // An unmounted drive looks exactly like a deleted worktree to git, and
  // pruning it is unrecoverable: prune removes `.git/worktrees/<name>`, after
  // which neither a remount nor `git worktree repair` brings the worktree
  // back, and the repair pass below would then delete the directory — with any
  // uncommitted work in it.
  //
  // Prune is all-or-nothing, so one disconnected worktree is enough to make
  // the whole pass unsafe. Do nothing until the drive is back.
  if (await hasDisconnectedWorktree(repoRoot)) {
    return;
  }

  // Drop git's metadata for worktrees whose directory is gone — e.g. when an
  // external tool (Claude Code's Agent tool, a script, manual `rm -rf`) deletes
  // the working dir without `git worktree remove`. The leftover entries under
  // `.git/worktrees/<name>/` cause every later git invocation in any sibling
  // worktree to fail with `fatal: not a git repository: …/.git/worktrees/<name>`.
  try {
    await git(repoRoot, ["worktree", "prune"]);
  } catch {
    // Non-fatal — if prune fails we still attempt the orphan-repair below.
  }

  // Both live roots, not every historical one — roots left behind by a
  // location change are deliberate.
  const roots = liveWorktreeRoots(repoRoot).filter((dir) => fs.existsSync(dir));
  if (roots.length === 0) {
    return;
  }

  // Collect paths that git currently knows about.
  let knownRaw: string;
  try {
    knownRaw = await git(repoRoot, ["worktree", "list", "--porcelain"]);
  } catch {
    return;
  }

  const known = new Set(listedWorktrees(knownRaw));

  // Scan managed directories for orphans.
  const orphanPaths: string[] = [];
  for (const root of roots) {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(root, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) {
        continue;
      }
      const dirPath = path.join(root, entry.name);
      const gitFile = path.join(dirPath, ".git");
      if (fs.existsSync(gitFile) && !known.has(canonicalPath(dirPath))) {
        orphanPaths.push(dirPath);
      }
    }
  }

  if (orphanPaths.length === 0) {
    return;
  }

  // `git worktree repair <path>...` re-creates the back-references in
  // `.git/worktrees/` for each listed path.
  try {
    await git(repoRoot, ["worktree", "repair", ...orphanPaths]);
  } catch {
    // Never delete: a worktree git has forgotten can still hold the only copy
    // of uncommitted work (e.g. its registration was pruned while the drive was away).
    for (const orphanPath of orphanPaths) {
      warn(`Failed to repair orphaned worktree: ${orphanPath}`);
    }
  }
}
