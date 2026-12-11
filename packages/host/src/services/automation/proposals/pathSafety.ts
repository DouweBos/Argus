/**
 * What a `delete_paths` proposal may never delete, enforced here rather than
 * in any prompt: a run writes the paths, so every one is checked as hostile.
 * One refusal blocks the whole action — a half-done cleanup is worse than none.
 */

import type { DeletePathsRefusal } from "@argus/remote-protocol";
import fs from "node:fs";
import path from "node:path";

/** More than this is a sweep that deserves to be split up. */
export const MAX_DELETE_PATHS = 50;
/** Anything touched this recently may still be in use. */
export const RECENT_MS = 24 * 60 * 60 * 1000;
const WALK_CONCURRENCY = 32;

export interface PathSafetyEnv {
  home: string;
  now: number;
  /** Null where there are no uids (Windows). */
  uid: number | null;
}

/** A path that passed, with what the host found under it. */
export interface CheckedPath {
  /** As the run wrote it, for the sheet and the result. */
  input: string;
  /** Symlinks resolved: what actually gets removed. Null when already gone. */
  real: string | null;
  bytes: number;
}

/** Credentials, personal files and Argus's own state, relative to home. */
const DENIED = [
  ".ssh",
  ".gnupg",
  ".aws",
  ".kube",
  ".claude",
  "Desktop",
  "Documents",
  "Pictures",
  "Library/Keychains",
  "Library/Messages",
  "Library/Mobile Documents",
];

/** Under an Argus home, only build output inside a worktree and run scratch. */
const ARGUS_ALLOWED = [
  { dir: "worktrees", minDepth: 3 },
  { dir: "automation-runs", minDepth: 1 },
];

/** `~/x` → `$HOME/x`. Null for anything neither absolute nor `~/`. */
export function expandPath(input: string, home: string): string | null {
  const raw = input.trim();
  if (raw === "~") {
    return home;
  }
  if (raw.startsWith("~/")) {
    return path.join(home, raw.slice(2));
  }

  return path.isAbsolute(raw) ? raw : null;
}

/** macOS and Windows match names case-insensitively, so the rules do too. */
function segments(rel: string): string[] {
  return rel
    .split(/[\\/]+/)
    .filter(Boolean)
    .map((s) => s.toLowerCase());
}

/** Why `rel` (relative to home, no `..`) is off-limits, or null. */
export function deniedReason(rel: string): string | null {
  const parts = segments(rel);
  if (parts.length === 0) {
    return "is your home folder";
  }
  if (parts.length === 1) {
    return "is a top-level folder of your home";
  }
  if (parts.includes(".git")) {
    return "is inside a git repository's .git folder";
  }
  if (parts.some((p) => p.endsWith(".photoslibrary"))) {
    return "is inside a Photos library";
  }
  for (const denied of DENIED) {
    const prefix = segments(denied);
    if (prefix.every((p, i) => parts[i] === p)) {
      return `is under ~/${denied}`;
    }
  }
  if (/^\.argus(-.*)?$/.test(parts[0])) {
    const allowed = ARGUS_ALLOWED.find(
      (a) => parts[1] === a.dir && parts.length - 2 >= a.minDepth,
    );
    if (!allowed) {
      return `is Argus's own state (only build output inside ~/${parts[0]}/worktrees/<project>/<slot>/ and ~/${parts[0]}/automation-runs/ may go)`;
    }
  }
  const base = parts[parts.length - 1];
  if (base.startsWith(".env")) {
    return "is an environment file";
  }

  return null;
}

/** Where `abs` sits under `home`, or null when it is outside it. */
function underHome(abs: string, home: string): string | null {
  const rel = path.relative(home, abs);
  if (rel === "") {
    return "";
  }
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    return null;
  }

  return rel;
}

/** The lexical rules: shape, `..`, home, the denylist. */
export function lexicalRefusal(input: string, home: string): string | null {
  const expanded = expandPath(input, home);
  if (!expanded) {
    return "is not an absolute or ~/ path";
  }
  if (
    input
      .trim()
      .split(/[\\/]+/)
      .includes("..")
  ) {
    return "contains ..";
  }
  const rel = underHome(path.normalize(expanded), home);
  if (rel === null) {
    return "is outside your home folder";
  }

  return deniedReason(rel);
}

interface Walked {
  bytes: number;
  newest: number;
  refusal: string | null;
}

/** Size, newest mtime and permission trouble under `root`, never following links. */
async function walk(
  root: string,
  stat: fs.Stats,
  env: PathSafetyEnv,
): Promise<Walked> {
  const found: Walked = { bytes: 0, newest: 0, refusal: null };
  const visit = (p: string, s: fs.Stats): string | null => {
    found.bytes += s.blocks ? s.blocks * 512 : s.size;
    found.newest = Math.max(found.newest, s.mtimeMs);
    if (env.uid !== null && s.uid !== env.uid) {
      return `needs sudo: ${p} belongs to another user`;
    }
    if (s.isDirectory() && (s.mode & 0o200) === 0) {
      return `needs sudo or chmod: ${p} is read-only`;
    }

    return null;
  };

  found.refusal = visit(root, stat);
  const queue = stat.isDirectory() ? [root] : [];
  const worker = async (): Promise<void> => {
    while (queue.length > 0 && !found.refusal) {
      const dir = queue.pop()!;
      let names: string[];
      try {
        names = await fs.promises.readdir(dir);
      } catch {
        found.refusal = `needs sudo: ${dir} cannot be read`;

        return;
      }
      for (const name of names) {
        const child = path.join(dir, name);
        const s = await fs.promises.lstat(child).catch(() => null);
        if (!s) {
          continue;
        }
        found.refusal ??= visit(child, s);
        if (s.isDirectory()) {
          queue.push(child);
        }
      }
    }
  };
  // Workers drain one shared queue; one that finds it empty exits early.
  let active: Promise<void>[] = [];
  do {
    active = Array.from(
      { length: Math.min(WALK_CONCURRENCY, queue.length) },
      worker,
    );
    await Promise.all(active);
  } while (queue.length > 0 && !found.refusal);

  return found;
}

/** Every filesystem rule for one lexically-allowed path. */
async function checkOnDisk(
  input: string,
  env: PathSafetyEnv,
  realHome: string,
): Promise<CheckedPath | DeletePathsRefusal> {
  const abs = path.normalize(expandPath(input, env.home)!);
  const stat = await fs.promises.lstat(abs).catch(() => null);
  if (!stat) {
    return { input, real: null, bytes: 0 };
  }
  if (stat.isSymbolicLink()) {
    // Removing the link frees nothing, and following it is the escape hatch.
    return { path: input, reason: "is a symlink; name what it points at" };
  }

  const real = await fs.promises.realpath(abs).catch(() => null);
  const realRel = real === null ? null : underHome(real, realHome);
  if (real === null || realRel === null) {
    return { path: input, reason: "resolves outside your home folder" };
  }
  const realDenied = deniedReason(realRel);
  if (realDenied) {
    return { path: input, reason: `resolves to ${real}, which ${realDenied}` };
  }
  if (stat.isDirectory()) {
    const git = await fs.promises
      .lstat(path.join(real, ".git"))
      .catch(() => null);
    if (git) {
      return {
        path: input,
        reason:
          "is a whole git checkout or worktree; retire it with delete_session instead",
      };
    }
  }
  try {
    await fs.promises.access(path.dirname(real), fs.constants.W_OK);
  } catch {
    return { path: input, reason: "needs sudo: its folder is not writable" };
  }

  const walked = await walk(real, stat, env);
  if (walked.refusal) {
    return { path: input, reason: walked.refusal };
  }
  const age = env.now - walked.newest;
  if (age < RECENT_MS) {
    const hours = Math.max(0, Math.floor(age / 3_600_000));

    return {
      path: input,
      reason: `was modified ${hours === 0 ? "less than an hour" : `${hours}h`} ago, so it may still be in use`,
    };
  }

  return { input, real, bytes: walked.bytes };
}

/** Collapse duplicates and paths inside another listed path. */
function outermostInputs(inputs: string[], home: string): string[] {
  const byPath = new Map<string, string>();
  for (const input of inputs) {
    const abs = path.normalize(expandPath(input, home)!);
    if (!byPath.has(abs)) {
      byPath.set(abs, input);
    }
  }
  const all = [...byPath.keys()];

  return all
    .filter(
      (p) =>
        !all.some((other) => other !== p && p.startsWith(other + path.sep)),
    )
    .map((p) => byPath.get(p)!);
}

/**
 * Check every path. `refusals` non-empty means nothing may be deleted; the
 * caller shows or throws them, never deletes the rest.
 */
export async function checkDeletePaths(
  inputs: string[],
  env: PathSafetyEnv,
): Promise<{ ok: CheckedPath[]; refusals: DeletePathsRefusal[] }> {
  if (inputs.length === 0) {
    return { ok: [], refusals: [{ path: "", reason: "names no paths" }] };
  }
  if (inputs.length > MAX_DELETE_PATHS) {
    return {
      ok: [],
      refusals: [
        {
          path: "",
          reason: `names ${inputs.length} paths; at most ${MAX_DELETE_PATHS} per proposal`,
        },
      ],
    };
  }

  const refusals: DeletePathsRefusal[] = [];
  for (const input of inputs) {
    const reason = lexicalRefusal(input, env.home);
    if (reason) {
      refusals.push({ path: input, reason });
    }
  }
  if (refusals.length > 0) {
    return { ok: [], refusals };
  }

  const realHome = await fs.promises.realpath(env.home).catch(() => env.home);
  const results = await Promise.all(
    outermostInputs(inputs, env.home).map((input) =>
      checkOnDisk(input, env, realHome),
    ),
  );
  const ok: CheckedPath[] = [];
  for (const result of results) {
    if ("reason" in result) {
      refusals.push(result);
    } else {
      ok.push(result);
    }
  }

  return { ok, refusals };
}
