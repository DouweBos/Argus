/**
 * Runner state keyed by a folder's path — Claude Code's transcripts, prompt
 * history and per-project config, Codex's rollouts, Gemini's chats — moved
 * out of reach when a worktree folder changes hands, so the next session in
 * that folder never sees the last one's chats. The archive is per session
 * under `$ARGUS_HOME/runner-archive/<session id>/`; lookups by id still find it.
 */

import { claudeProjectSlug } from "@argus/agent-runner";
import { canonicalPath } from "@argus/host-kit";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { warn } from "@argus/host/logger";
import { argusHomeDir } from "../../lib/argusHome";

export function runnerArchiveRoot(): string {
  return path.join(argusHomeDir(), "runner-archive");
}

/** Archived `projects/` dirs, for lookups of a conversation by id. */
export function archivedClaudeProjectRoots(): string[] {
  let owners: string[];
  try {
    owners = fs.readdirSync(runnerArchiveRoot());
  } catch {
    return [];
  }

  return owners
    .map((o) => path.join(runnerArchiveRoot(), o, "claude", "projects"))
    .filter((dir) => fs.existsSync(dir));
}

/** `~/.claude` and every Argus account's own config dir. */
function claudeConfigDirs(): string[] {
  const dirs = [path.join(os.homedir(), ".claude")];
  const accounts = path.join(argusHomeDir(), "claude-accounts");
  try {
    for (const id of fs.readdirSync(accounts)) {
      dirs.push(path.join(accounts, id, "config"));
    }
  } catch {
    // No extra accounts.
  }

  return dirs;
}

function claudeJsonFiles(): string[] {
  return [
    path.join(os.homedir(), ".claude.json"),
    ...claudeConfigDirs()
      .slice(1)
      .map((d) => path.join(d, ".claude.json")),
  ];
}

/** Real files only, each once: account config dirs symlink most of `~/.claude`. */
function unique(paths: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of paths) {
    let real: string;
    try {
      real = fs.realpathSync(p);
    } catch {
      continue;
    }
    if (!seen.has(real)) {
      seen.add(real);
      out.push(real);
    }
  }

  return out;
}

function writeAtomic(file: string, body: string): void {
  const mode = fs.statSync(file).mode & 0o777;
  const tmp = `${file}.argus-${process.pid}.tmp`;
  fs.writeFileSync(tmp, body, { mode });
  fs.renameSync(tmp, file);
}

/** Moves `from` to `to`, picking a free name rather than overwriting. */
function moveAside(from: string, to: string): void {
  let target = to;
  for (let n = 2; fs.existsSync(target); n++) {
    target = `${to}-${n}`;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  try {
    fs.renameSync(from, target);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EXDEV") {
      throw e;
    }
    fs.cpSync(from, target, { recursive: true, verbatimSymlinks: true });
    fs.rmSync(from, { recursive: true, force: true });
  }
}

function archiveClaudeProjects(cwds: string[], dest: string): number {
  let moved = 0;
  const roots = unique(claudeConfigDirs().map((d) => path.join(d, "projects")));
  for (const root of roots) {
    for (const slug of new Set(cwds.map(claudeProjectSlug))) {
      const dir = path.join(root, slug);
      if (fs.existsSync(dir)) {
        moveAside(dir, path.join(dest, "claude", "projects", slug));
        moved += 1;
      }
    }
  }

  return moved;
}

function archiveClaudeHistory(cwds: string[], dest: string): number {
  let moved = 0;
  const files = unique(
    claudeConfigDirs().map((d) => path.join(d, "history.jsonl")),
  );
  for (const file of files) {
    const lines = fs.readFileSync(file, "utf8").split("\n");
    const keep: string[] = [];
    const mine: string[] = [];
    for (const line of lines) {
      let project: unknown;
      try {
        project = line.trim()
          ? (JSON.parse(line) as { project?: unknown }).project
          : undefined;
      } catch {
        project = undefined;
      }
      (typeof project === "string" && cwds.includes(project)
        ? mine
        : keep
      ).push(line);
    }
    if (mine.length === 0) {
      continue;
    }
    fs.mkdirSync(path.join(dest, "claude"), { recursive: true });
    fs.appendFileSync(
      path.join(dest, "claude", "history.jsonl"),
      `${mine.join("\n")}\n`,
    );
    writeAtomic(file, keep.join("\n"));
    moved += mine.length;
  }

  return moved;
}

function archiveClaudeJson(cwds: string[], dest: string): number {
  let moved = 0;
  for (const file of unique(claudeJsonFiles())) {
    let config: { projects?: Record<string, unknown> };
    try {
      config = JSON.parse(fs.readFileSync(file, "utf8")) as typeof config;
    } catch {
      continue;
    }
    const keys = cwds.filter((c) => config.projects && c in config.projects);
    if (keys.length === 0 || !config.projects) {
      continue;
    }
    const entries = Object.fromEntries(
      keys.map((k) => [k, config.projects?.[k]]),
    );
    const kept = new Set(keys);
    config.projects = Object.fromEntries(
      Object.entries(config.projects).filter(([k]) => !kept.has(k)),
    );
    const label = crypto
      .createHash("sha256")
      .update(file)
      .digest("hex")
      .slice(0, 8);
    fs.mkdirSync(path.join(dest, "claude"), { recursive: true });
    fs.writeFileSync(
      path.join(dest, "claude", `claude-json-${label}.json`),
      JSON.stringify({ file, projects: entries }, null, 2),
    );
    writeAtomic(file, JSON.stringify(config, null, 2));
    moved += keys.length;
  }

  return moved;
}

export function codexHome(): string {
  return process.env.CODEX_HOME ?? path.join(os.homedir(), ".codex");
}

/** The `cwd` a Codex rollout recorded in its first line. */
export function rolloutCwd(file: string): string | null {
  let fd: number | null = null;
  try {
    fd = fs.openSync(file, "r");
    const buf = Buffer.alloc(64 * 1024);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    const first = buf.subarray(0, n).toString("utf8").split("\n")[0] ?? "";
    const meta = JSON.parse(first) as { payload?: { cwd?: unknown } };

    return typeof meta.payload?.cwd === "string" ? meta.payload.cwd : null;
  } catch {
    return null;
  } finally {
    if (fd !== null) {
      fs.closeSync(fd);
    }
  }
}

function rollouts(dir: string): string[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  return entries.flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      return rollouts(full);
    }

    return e.isFile() && e.name.endsWith(".jsonl") ? [full] : [];
  });
}

function archiveCodex(cwds: string[], dest: string): number {
  const sessions = path.join(codexHome(), "sessions");
  let moved = 0;
  for (const file of rollouts(sessions)) {
    const cwd = rolloutCwd(file);
    if (cwd && cwds.includes(cwd)) {
      moveAside(
        file,
        path.join(dest, "codex", "sessions", path.relative(sessions, file)),
      );
      moved += 1;
    }
  }

  return moved;
}

/** Gemini CLI keeps a folder's chats and prompt log under a hash of its path. */
function archiveGemini(cwds: string[], dest: string): number {
  const tmp = path.join(os.homedir(), ".gemini", "tmp");
  let moved = 0;
  for (const cwd of cwds) {
    const hash = crypto.createHash("sha256").update(cwd).digest("hex");
    const dir = path.join(tmp, hash);
    if (fs.existsSync(dir)) {
      moveAside(dir, path.join(dest, "gemini", "tmp", hash));
      moved += 1;
    }
  }

  return moved;
}

export interface ArchiveOwner {
  /** The session that used the folder; absent when it's unknown (a stray). */
  sessionId?: string;
  branch?: string;
  repoRoot: string;
}

/**
 * Move every runner store keyed by `worktreePath` into the archive. Each store
 * is tried on its own, so one that fails doesn't keep the others in place.
 * Returns how many entries moved.
 */
export function archiveRunnerStores(
  worktreePath: string,
  owner: ArchiveOwner,
): number {
  const cwds = [...new Set([worktreePath, canonicalPath(worktreePath)])];
  const id =
    owner.sessionId && /^[\w-]+$/.test(owner.sessionId)
      ? owner.sessionId
      : `orphaned-${Date.now()}`;
  const dest = path.join(runnerArchiveRoot(), id);
  let moved = 0;
  for (const step of [
    archiveClaudeProjects,
    archiveClaudeHistory,
    archiveClaudeJson,
    archiveCodex,
    archiveGemini,
  ]) {
    try {
      moved += step(cwds, dest);
    } catch (e) {
      warn(`runner archive: ${step.name} failed for ${worktreePath}:`, e);
    }
  }
  if (moved > 0) {
    fs.writeFileSync(
      path.join(dest, "owner.json"),
      JSON.stringify(
        {
          session_id: owner.sessionId ?? null,
          branch: owner.branch ?? null,
          repo_root: owner.repoRoot,
          path: worktreePath,
          archived_at: Date.now(),
        },
        null,
        2,
      ),
    );
  }

  return moved;
}

/** An archived Codex rollout for `threadId`, or null. */
function archivedRollout(threadId: string): string | null {
  let owners: string[];
  try {
    owners = fs.readdirSync(runnerArchiveRoot());
  } catch {
    return null;
  }
  for (const owner of owners) {
    const found = rollouts(
      path.join(runnerArchiveRoot(), owner, "codex", "sessions"),
    ).find((f) => path.basename(f).includes(threadId));
    if (found) {
      return found;
    }
  }

  return null;
}

/**
 * Codex resumes a thread only from its own `sessions/`. An archived one is
 * moved back for the session resuming it, re-labelled with that session's
 * folder, so it's archived again with that session.
 */
export function restoreArchivedRollout(threadId: string, cwd: string): void {
  if (!/^[\w-]+$/.test(threadId)) {
    return;
  }
  const file = archivedRollout(threadId);
  if (!file) {
    return;
  }
  try {
    const [first, ...rest] = fs.readFileSync(file, "utf8").split("\n");
    const meta = JSON.parse(first) as { payload?: Record<string, unknown> };
    if (meta.payload) {
      meta.payload.cwd = cwd;
    }
    const marker = `${path.sep}codex${path.sep}sessions${path.sep}`;
    const rel = file.slice(file.indexOf(marker) + marker.length);
    const target = path.join(codexHome(), "sessions", rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, [JSON.stringify(meta), ...rest].join("\n"));
    fs.rmSync(file);
  } catch (e) {
    warn(`runner archive: couldn't restore Codex thread ${threadId}:`, e);
  }
}
