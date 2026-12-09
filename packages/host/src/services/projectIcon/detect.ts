/**
 * A project's icon: its app icon or favicon, found among its tracked files,
 * checked, and shrunk to a small PNG. Projects with nothing we're sure of get
 * null, and the clients draw their initials instead.
 *
 * `projects.list` must not wait on a scan, so it reads `cachedProjectIcon` and
 * the scan runs behind it; results that change fire one `project:icons`, which
 * the gateway turns into `projects.changed` so clients list again. Every scan
 * is saved (see `store.ts`), so a restart shows the last icon straight away.
 */

import fs from "node:fs/promises";
import path from "node:path";
import { addHostEventSink, emitHostEvent } from "@argus/host/bus";
import { createLogger } from "@argus/host/logger";
import { loadArgusConfig } from "../session/argusConfig";
import { git } from "../session/git";
import { capture } from "../telemetry/telemetry";
import {
  type Candidate,
  type IconSource,
  PATHSPECS,
  appIconImages,
  expoIcon,
  rankCandidates,
} from "./candidates";
import { iconComposerImages, renderIconComposer } from "./iconComposer";
import {
  type Bitmap,
  decodeIcon,
  encodePng,
  looksLikeIcon,
  shrink,
} from "./image";
import { ICON_SCAN_VERSION, loadSavedIcon, saveIcon } from "./store";

const log = createLogger("projectIcon");

/** Icons change rarely; look again after this long. */
const TTL_MS = 24 * 60 * 60 * 1000;
/** A failed scan (drive unmounted, read error) is tried again after this long. */
export const RETRY_MS = 5 * 60 * 1000;
/** Bigger than any real icon; past this it's art, not an icon. */
const MAX_BYTES = 4 * 1024 * 1024;

interface Entry {
  /** Base64 PNG, or null when nothing qualified. */
  icon: string | null;
  at: number;
  /** Found by older detection rules: shown, but scanned again. */
  outdated: boolean;
}

const cache = new Map<string, Entry>();
const inFlight = new Map<string, Promise<void>>();
/** Scans settle together at launch; clients list projects again once for all of them. */
const ANNOUNCE_DELAY_MS = 100;
let announceTimer: ReturnType<typeof setTimeout> | null = null;

function announceIcons(): void {
  if (announceTimer) {
    return;
  }
  announceTimer = setTimeout(() => {
    announceTimer = null;
    emitHostEvent("project:icons");
  }, ANNOUNCE_DELAY_MS);
  announceTimer.unref?.();
}

/**
 * The project's icon as last found (base64 PNG), or null. Starts a scan when
 * there's no answer yet or it has gone stale.
 */
export function cachedProjectIcon(repoRoot: string): string | null {
  const entry = cache.get(repoRoot) ?? fromDisk(repoRoot);
  if (!entry || entry.outdated || Date.now() - entry.at > TTL_MS) {
    refresh(repoRoot);
  }

  return entry?.icon ?? null;
}

/** The saved scan, remembered so the file is read once per run. */
function fromDisk(repoRoot: string): Entry | undefined {
  const saved = loadSavedIcon(repoRoot);
  if (!saved) {
    return undefined;
  }
  const entry = {
    icon: saved.icon,
    at: saved.checked_at,
    outdated: saved.version !== ICON_SCAN_VERSION,
  };
  cache.set(repoRoot, entry);

  return entry;
}

function refresh(repoRoot: string): void {
  if (inFlight.has(repoRoot)) {
    return;
  }
  const run = findProjectIcon(repoRoot)
    .then(
      (found) => {
        const icon = found?.icon ?? null;
        const before = cache.get(repoRoot);
        const at = Date.now();
        // Each scan (at most daily per project): how often projects get an icon, and from where.
        capture("project_icon_detected", { source: found?.source ?? "none" });
        cache.set(repoRoot, { icon, at, outdated: false });
        saveIcon(repoRoot, {
          version: ICON_SCAN_VERSION,
          icon,
          checked_at: at,
        });
        if ((before?.icon ?? null) !== icon) {
          announceIcons();
        }
      },
      (err: unknown) => {
        // A folder that's gone for now (an unmounted drive) or a failed read
        // isn't "no icon": keep the last answer, unsaved, and try again later.
        log.warn("icon detection failed", { error: String(err) });
        const before = cache.get(repoRoot);
        cache.set(repoRoot, {
          icon: before?.icon ?? null,
          at: Date.now() - TTL_MS + RETRY_MS,
          outdated: false,
        });
      },
    )
    .finally(() => inFlight.delete(repoRoot));
  inFlight.set(repoRoot, run);
}

let stopWatching: (() => void) | null = null;

/** Look again as soon as a project's `icon` setting changes, rather than a day later. */
export function startProjectIconWatch(): void {
  stopWatching ??= addHostEventSink((channel, args) => {
    if (channel !== "argus_config:changed") {
      return;
    }
    const change = args[0] as { repoRoot?: string; keys?: string[] } | null;
    if (change?.repoRoot && change.keys?.includes("icon")) {
      cache.delete(change.repoRoot);
      refresh(change.repoRoot);
    }
  });
}

export function stopProjectIconWatch(): void {
  stopWatching?.();
  stopWatching = null;
}

/** Scan a repo for its icon now: base64 PNG, or null. */
export async function detectProjectIcon(
  repoRoot: string,
): Promise<string | null> {
  return (await findProjectIcon(repoRoot).catch(() => null))?.icon ?? null;
}

async function exists(dir: string): Promise<boolean> {
  try {
    await fs.access(dir);

    return true;
  } catch {
    return false;
  }
}

/** What the project's `icon` setting points at, as a candidate. */
export function configuredCandidate(setting: string): Candidate | null {
  const rel = path.posix
    .normalize(setting.replace(/\\/g, "/"))
    .replace(/\/+$/, "");
  if (rel.startsWith("..") || path.posix.isAbsolute(rel)) {
    return null;
  }
  const lower = rel.toLowerCase();
  const base = { source: "project_setting" as const, tier: -1, rank: 0 };
  if (lower.endsWith(".appiconset")) {
    return { ...base, path: `${rel}/Contents.json`, kind: "appiconset" };
  }
  if (lower.endsWith(".icon")) {
    return { ...base, path: `${rel}/icon.json`, kind: "iconcomposer" };
  }
  if (lower.endsWith("contents.json")) {
    return { ...base, path: rel, kind: "appiconset" };
  }
  if (lower.endsWith("icon.json")) {
    return { ...base, path: rel, kind: "iconcomposer" };
  }
  if (lower.endsWith(".json")) {
    return { ...base, path: rel, kind: "expo" };
  }

  return { ...base, path: rel, kind: "image" };
}

function configuredIcon(repoRoot: string): Candidate | null {
  try {
    const setting = loadArgusConfig(repoRoot).icon;

    return setting ? configuredCandidate(setting) : null;
  } catch {
    return null;
  }
}

async function iconOf(
  repoRoot: string,
  candidate: Candidate,
): Promise<string | null> {
  if (candidate.kind === "iconcomposer") {
    return composedIcon(repoRoot, candidate.path);
  }
  for (const file of await imagesOf(repoRoot, candidate)) {
    const icon = await readIcon(repoRoot, file);
    if (icon) {
      return icon;
    }
  }

  return null;
}

/** An Icon Composer icon flattened; its layers live in `Assets/` beside `icon.json`. */
async function composedIcon(
  repoRoot: string,
  iconJsonPath: string,
): Promise<string | null> {
  const text = await readText(path.join(repoRoot, iconJsonPath));
  if (!text) {
    return null;
  }
  const assets = path.join(repoRoot, path.dirname(iconJsonPath), "Assets");
  const layers = new Map<string, Bitmap | null>();
  try {
    // Read every layer up front: the renderer is synchronous.
    for (const name of iconComposerImages(text)) {
      const full = path.join(assets, name);
      if (!full.startsWith(assets + path.sep) || layers.has(name)) {
        continue;
      }
      layers.set(name, await readBitmap(full));
    }
    const bitmap = renderIconComposer(text, (n) => layers.get(n) ?? null);

    return bitmap && looksLikeIcon(bitmap)
      ? encodePng(bitmap).toString("base64")
      : null;
  } catch {
    return null;
  }
}

async function findProjectIcon(
  repoRoot: string,
): Promise<{ icon: string; source: IconSource } | null> {
  const configured = configuredIcon(repoRoot);
  if (configured) {
    const icon = await iconOf(repoRoot, configured).catch(() => null);
    if (icon) {
      return { icon, source: configured.source };
    }
  }
  let listed: string;
  try {
    listed = await git(repoRoot, ["ls-files", "-z", "--", ...PATHSPECS]);
  } catch (err) {
    if (!(await exists(repoRoot))) {
      // Gone for now, not iconless: the caller keeps what it had.
      throw err;
    }

    // Not a git checkout (or git is missing): no icon rather than a guess.
    return null;
  }
  const candidates = rankCandidates(listed.split("\0").filter(Boolean));
  for (const candidate of candidates) {
    const icon = await iconOf(repoRoot, candidate);
    if (icon) {
      return { icon, source: candidate.source };
    }
  }

  return null;
}

/** The image files a candidate points at, repo-relative and inside the repo. */
async function imagesOf(
  repoRoot: string,
  candidate: Candidate,
): Promise<string[]> {
  if (candidate.kind === "image") {
    return [candidate.path];
  }
  const text = await readText(path.join(repoRoot, candidate.path));
  if (!text) {
    return [];
  }
  const dir = path.posix.dirname(candidate.path);
  try {
    const names =
      candidate.kind === "appiconset"
        ? appIconImages(text)
        : [expoIcon(text)].filter((n): n is string => n !== null);

    return names
      .map((n) => path.posix.normalize(path.posix.join(dir, n)))
      .filter((p) => !p.startsWith("..") && !path.posix.isAbsolute(p));
  } catch {
    return [];
  }
}

async function readBitmap(full: string): Promise<Bitmap | null> {
  try {
    const stat = await fs.stat(full);
    if (!stat.isFile() || stat.size > MAX_BYTES) {
      return null;
    }

    return decodeIcon(await fs.readFile(full));
  } catch {
    return null;
  }
}

async function readIcon(
  repoRoot: string,
  file: string,
): Promise<string | null> {
  const full = path.join(repoRoot, file);
  try {
    const bitmap = await readBitmap(full);
    if (!bitmap || !looksLikeIcon(bitmap)) {
      return null;
    }

    return encodePng(shrink(bitmap)).toString("base64");
  } catch {
    return null;
  }
}

async function readText(full: string): Promise<string | null> {
  try {
    const stat = await fs.stat(full);

    return stat.size > 256 * 1024 ? null : await fs.readFile(full, "utf8");
  } catch {
    return null;
  }
}

/** Tests only. */
export function resetProjectIconCache(): void {
  cache.clear();
  inFlight.clear();
  if (announceTimer) {
    clearTimeout(announceTimer);
    announceTimer = null;
  }
}
