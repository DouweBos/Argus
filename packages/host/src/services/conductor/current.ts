/**
 * `~/.argus/conductor/current`: a symlink (a junction on Windows) to the
 * conductor tree Argus uses, bundled or pinned. Agents, terminals and the host
 * put `current/bin` on PATH, so switching versions never means editing PATH.
 */

import fs from "node:fs";
import path from "node:path";
import { argusHomeDir } from "../../lib/argusHome";
import { compareVersions } from "./registry";

type Env = Record<string, string | undefined>;

const CURRENT = "current";
const STABLE_DIR_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

/** Where pinned versions install (`<root>/<version>/`) and `current` lives. */
export function conductorRoot(home: string = argusHomeDir()): string {
  return path.join(home, "conductor");
}

export function currentLinkPath(root: string = conductorRoot()): string {
  return path.join(root, CURRENT);
}

export function currentBinDir(root: string = conductorRoot()): string {
  return path.join(currentLinkPath(root), "bin");
}

/** Where `current` points now, or null when it is missing or not a link. */
export function readCurrentLink(root: string = conductorRoot()): string | null {
  try {
    return path.resolve(root, fs.readlinkSync(currentLinkPath(root)));
  } catch {
    return null;
  }
}

/**
 * Point `current` at `target`, swapping the link atomically where the OS can.
 * Returns whether it moved.
 */
export function updateCurrentLink(
  target: string,
  root: string = conductorRoot(),
  platform: NodeJS.Platform = process.platform,
): boolean {
  const resolved = path.resolve(target);
  if (readCurrentLink(root) === resolved) {
    return false;
  }
  fs.mkdirSync(root, { recursive: true });
  const link = currentLinkPath(root);
  const type = platform === "win32" ? "junction" : "dir";
  const tmp = `${link}.${process.pid}.tmp`;
  fs.rmSync(tmp, { force: true });
  fs.symlinkSync(resolved, tmp, type);
  try {
    fs.renameSync(tmp, link);
  } catch {
    // Windows won't rename over a junction.
    fs.rmSync(tmp, { force: true });
    fs.rmSync(link, { force: true });
    fs.symlinkSync(resolved, link, type);
  }

  return true;
}

/**
 * PATH with every `<root>/<version>/bin` entry dropped and `current/bin` in
 * front: an app launched from a shell an older Argus set up inherits those.
 */
export function withCurrentConductorPath(
  pathValue: string,
  root: string = conductorRoot(),
  platform: NodeJS.Platform = process.platform,
): string {
  const p = platform === "win32" ? path.win32 : path.posix;
  const normalizedRoot = p.resolve(root);
  const bin = p.join(normalizedRoot, CURRENT, "bin");
  const kept = pathValue.split(p.delimiter).filter((entry) => {
    if (!entry) {
      return false;
    }
    const resolved = p.resolve(entry);

    return (
      resolved !== bin &&
      !(
        p.dirname(p.dirname(resolved)) === normalizedRoot &&
        p.basename(resolved) === "bin"
      )
    );
  });

  return [bin, ...kept].join(p.delimiter);
}

/** Apply {@link withCurrentConductorPath} to `env`'s PATH in place. */
export function applyCurrentConductorPath(
  env: Env,
  root: string = conductorRoot(),
  platform: NodeJS.Platform = process.platform,
): void {
  const key =
    platform === "win32"
      ? (Object.keys(env).find((k) => k.toUpperCase() === "PATH") ?? "Path")
      : "PATH";
  env[key] = withCurrentConductorPath(env[key] ?? "", root, platform);
}

/**
 * Delete installed versions under `root` but `active` and the newest other
 * one, so a version picked by mistake is one step back. Returns what went.
 */
export function pruneConductorInstalls(
  active: string | null,
  root: string = conductorRoot(),
): string[] {
  let names: string[];
  try {
    names = fs.readdirSync(root);
  } catch {
    return [];
  }
  const versions = names
    .filter((n) => STABLE_DIR_RE.test(n))
    .filter((n) => fs.lstatSync(path.join(root, n)).isDirectory())
    .sort((a, b) => compareVersions(b, a));
  const previous = versions.find((v) => v !== active);
  const removed: string[] = [];
  for (const v of versions) {
    if (v === active || v === previous) {
      continue;
    }
    fs.rmSync(path.join(root, v), { recursive: true, force: true });
    removed.push(v);
  }

  return removed;
}
