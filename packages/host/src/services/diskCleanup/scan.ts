/**
 * Find build output nobody owns any more, plus what projects declared
 * disposable. Every item carries how to remove it, so a reclaim acts on
 * exactly what the scan found.
 */

import { canonicalPath } from "@argus/host-kit";
import type { DiskCategory } from "@argus/remote-protocol";
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { argusHomeDir } from "../../lib/argusHome";
import { appState } from "../../state";
import { agentTmpRoot } from "../agent/agentTmp";
import { isAgentBusy } from "../agent/busy";
import { loadArgusConfig } from "../session/argusConfig";
import { git } from "../session/git";
import { isOnMissingVolume } from "../session/volumeAvailability";
import { worktreeRootsForRepo } from "../session/worktreeLocation";
import { discardFreeSlots, isPoolBusy } from "../session/worktreePool";
import { loadFreeSlots } from "../session/worktreePoolStore";
import {
  deleteRecordedSimulator,
  simulatorHeldOutside,
} from "../simulator/agentSimulators";
import {
  forgetCreatedSimulator,
  loadCreatedSimulators,
} from "../simulator/createdSimulators";
import { listSimulators } from "../simulator/simulatorList";
import { orphanDerivedData } from "./derivedData";
import { disposableMatches } from "./disposable";

const execFileAsync = promisify(execFile);
const DU_TIMEOUT_MS = 120_000;
/** A folder this fresh may still be mid-creation. */
const LEFTOVER_MIN_AGE_MS = 60 * 60 * 1000;

export interface FoundItem {
  category: DiskCategory;
  name: string;
  project_name: string | null;
  path: string;
  /** Every path the item frees, measured together. */
  paths: string[];
  bytes: number | null;
  remove: () => Promise<void>;
}

export async function measure(paths: string[]): Promise<number | null> {
  if (paths.length === 0) {
    return 0;
  }
  if (process.platform === "win32") {
    return walkSize(paths);
  }
  try {
    const { stdout } = await execFileAsync("du", ["-sk", "-c", ...paths], {
      timeout: DU_TIMEOUT_MS,
      maxBuffer: 16 * 1024 * 1024,
    });
    const total = stdout.trim().split("\n").pop() ?? "";
    const kb = Number.parseInt(total.split(/\s/)[0] ?? "", 10);

    return Number.isFinite(kb) ? kb * 1024 : null;
  } catch {
    return null;
  }
}

/** Bytes under `paths` without following links, for where there's no `du`. */
export async function walkSize(paths: string[]): Promise<number | null> {
  let total = 0;
  const visit = async (p: string): Promise<void> => {
    const stat = await fs.promises.lstat(p).catch(() => null);
    if (!stat) {
      return;
    }
    if (stat.isDirectory()) {
      const entries = await fs.promises.readdir(p).catch(() => []);
      for (const entry of entries) {
        await visit(path.join(p, entry));
      }
    } else {
      total += stat.size;
    }
  };
  try {
    for (const p of paths) {
      await visit(p);
    }
  } catch {
    return null;
  }

  return total;
}

function rmPath(p: string): Promise<void> {
  // `rm` never follows a symlink it's given: the link goes, not its target.
  return fs.promises.rm(p, { recursive: true, force: true });
}

function projectName(repoRoot: string): string {
  return path.basename(repoRoot);
}

/** Every folder Argus makes worktrees in, for every open project. */
export function argusRoots(): string[] {
  const roots = new Set<string>([path.join(argusHomeDir(), "worktrees")]);
  for (const repoRoot of appState.repoRoots) {
    for (const root of worktreeRootsForRepo(repoRoot)) {
      roots.add(root);
    }
  }

  return [...roots].flatMap((r) => [r, canonicalPath(r)]);
}

function freeSlotItems(): FoundItem[] {
  return loadFreeSlots()
    .filter((s) => fs.existsSync(s.path) && !isOnMissingVolume(s.path))
    .map((slot) => ({
      category: "free_slots" as const,
      name: path.basename(slot.path),
      project_name: projectName(slot.repo_root),
      path: slot.path,
      paths: [slot.path],
      bytes: null,
      remove: async () => {
        const removed = await discardFreeSlots(slot.repo_root, [slot.path]);
        if (removed.length === 0) {
          throw `couldn't remove ${slot.path}`;
        }
      },
    }));
}

async function derivedDataItems(): Promise<FoundItem[]> {
  return (await orphanDerivedData(argusRoots())).map((d) => ({
    category: "derived_data" as const,
    name: path.basename(d.dir),
    project_name: null,
    path: d.dir,
    paths: [d.dir],
    bytes: null,
    remove: () => rmPath(d.dir),
  }));
}

function simulatorDir(udid: string): string {
  return path.join(
    os.homedir(),
    "Library/Developer/CoreSimulator/Devices",
    udid,
  );
}

async function simulatorItems(): Promise<FoundItem[]> {
  const created = loadCreatedSimulators();
  if (created.length === 0) {
    return [];
  }
  const devices = await listSimulators().catch(() => []);
  const reserved = new Set(
    [...appState.simulatorReservations.values()].map((r) => r.udid),
  );
  const items: FoundItem[] = [];
  for (const sim of created) {
    const device = devices.find((d) => d.udid === sim.udid);
    if (!device) {
      forgetCreatedSimulator(sim.udid);
      continue;
    }
    if (sim.session_id) {
      // An agent's: it goes once its session no longer has a folder.
      const owner = appState.sessions.get(sim.session_id);
      if (
        (owner && owner.unavailable_reason !== "paused") ||
        simulatorHeldOutside(sim.udid, sim.session_id)
      ) {
        continue;
      }
    } else if (
      appState.repoRoots.has(sim.repo_root) ||
      reserved.has(sim.udid) ||
      device.booted
    ) {
      continue;
    }
    items.push({
      category: "simulators",
      name: device.name,
      project_name: projectName(sim.repo_root),
      path: simulatorDir(sim.udid),
      paths: [simulatorDir(sim.udid)],
      bytes: null,
      remove: () => deleteRecordedSimulator(sim),
    });
  }

  return items;
}

function registeredWorktrees(listing: string): Set<string> {
  return new Set(
    listing
      .split("\n")
      .filter((l) => l.startsWith("worktree "))
      .map((l) => l.slice("worktree ".length).trim()),
  );
}

async function leftoverItems(now: number): Promise<FoundItem[]> {
  const items: FoundItem[] = [];
  const sessionPaths = new Set(
    [...appState.sessions.values()].map((s) => s.path),
  );
  const free = new Set(loadFreeSlots().map((s) => s.path));
  for (const repoRoot of appState.repoRoots) {
    if (isOnMissingVolume(repoRoot)) {
      continue;
    }
    const listing = await git(repoRoot, [
      "worktree",
      "list",
      "--porcelain",
    ]).catch(() => null);
    if (listing === null) {
      continue;
    }
    const registered = registeredWorktrees(listing);
    for (const root of worktreeRootsForRepo(repoRoot)) {
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(root, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        const dir = path.join(root, entry.name);
        // A folder with a `.git` may hold the only copy of someone's work.
        if (
          !entry.isDirectory() ||
          entry.name.startsWith(".") ||
          fs.existsSync(path.join(dir, ".git")) ||
          registered.has(dir) ||
          registered.has(canonicalPath(dir)) ||
          free.has(dir) ||
          sessionPaths.has(dir) ||
          isPoolBusy(dir) ||
          now - fs.lstatSync(dir).mtimeMs < LEFTOVER_MIN_AGE_MS
        ) {
          continue;
        }
        items.push({
          category: "leftovers",
          name: entry.name,
          project_name: projectName(repoRoot),
          path: dir,
          paths: [dir],
          bytes: null,
          remove: () => rmPath(dir),
        });
      }
    }
  }

  let tmpEntries: string[] = [];
  try {
    tmpEntries = fs.readdirSync(agentTmpRoot());
  } catch {
    tmpEntries = [];
  }
  for (const id of tmpEntries) {
    if (appState.agents.has(id)) {
      continue;
    }
    const dir = path.join(agentTmpRoot(), id);
    items.push({
      category: "leftovers",
      name: "Agent temp files",
      project_name: null,
      path: dir,
      paths: [dir],
      bytes: null,
      remove: () => rmPath(dir),
    });
  }

  return items;
}

/** A folder an agent is working in, or a session still being set up or removed, is left alone. */
function inUse(worktreePath: string): boolean {
  for (const session of appState.sessions.values()) {
    if (session.path !== worktreePath) {
      continue;
    }
    if (session.status !== "ready") {
      return true;
    }
    for (const agent of appState.agents.values()) {
      if (agent.sessionId === session.id && isAgentBusy(agent)) {
        return true;
      }
    }
  }

  return isPoolBusy(worktreePath);
}

/** Folders a project's disposable rules apply to: its worktrees inside Argus's roots. */
function projectFolders(repoRoot: string): string[] {
  const roots = worktreeRootsForRepo(repoRoot);
  const under = (p: string) => roots.some((r) => path.dirname(p) === r);
  const held = [...appState.sessions.values()]
    .filter(
      (s) => s.kind === "worktree" && s.repo_root === repoRoot && under(s.path),
    )
    .map((s) => s.path);
  const free = loadFreeSlots()
    .filter((s) => s.repo_root === repoRoot)
    .map((s) => s.path);

  return [...new Set([...held, ...free])].filter(
    (p) => fs.existsSync(p) && !isOnMissingVolume(p),
  );
}

async function disposableItems(now: number): Promise<FoundItem[]> {
  const items: FoundItem[] = [];
  for (const repoRoot of appState.repoRoots) {
    let rules;
    try {
      rules = loadArgusConfig(repoRoot).disk_cleanup?.disposable ?? [];
    } catch {
      continue;
    }
    if (rules.length === 0) {
      continue;
    }
    for (const folder of projectFolders(repoRoot)) {
      if (inUse(folder)) {
        continue;
      }
      const rels = await disposableMatches(folder, rules, now).catch(() => []);
      if (rels.length === 0) {
        continue;
      }
      const paths = rels.map((rel) => path.join(folder, rel));
      items.push({
        category: "disposable",
        name: path.basename(folder),
        project_name: projectName(repoRoot),
        path: folder,
        paths,
        bytes: null,
        remove: async () => {
          if (inUse(folder)) {
            throw `${folder} is in use`;
          }
          for (const p of paths) {
            await rmPath(p);
          }
        },
      });
    }
  }

  return items;
}

export async function scanDisk(
  categories: DiskCategory[],
  now = Date.now(),
): Promise<FoundItem[]> {
  const want = new Set(categories);
  const groups = await Promise.all([
    want.has("free_slots") ? freeSlotItems() : [],
    want.has("derived_data") ? derivedDataItems() : [],
    want.has("simulators") ? simulatorItems() : [],
    want.has("leftovers") ? leftoverItems(now) : [],
    want.has("disposable") ? disposableItems(now) : [],
  ]);
  const items = groups.flat();
  for (const item of items) {
    item.bytes = await measure(item.paths);
  }

  return items;
}
