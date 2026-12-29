/**
 * Path helpers for the bundled conductor CLI.
 *
 * Argus ships a self-contained conductor tree:
 *
 * - **Packaged app:** `<resourcesPath>/conductor/`
 * - **Development:** `<project>/native/conductor/`
 *
 * Inside that tree, `bin/conductor` is a small Node shim written once by
 * `scripts/prepare-conductor.ts`. The shim resolves its entry point via
 * `__dirname`-relative lookup, so it works in both layouts without having to
 * be rewritten at runtime.
 *
 * The shim exists because agents invoke `conductor --device ios` or
 * `--device web` — placeholders that only Argus understands. The shim
 * intercepts argv, POSTs to the MCP resolver to lazily acquire a simulator
 * or headless Chromium, and rewrites argv with the real device ID before
 * exec'ing the real conductor. Lazy acquisition means agents that never
 * touch a runtime never spin one up, and it runs before Claude's Bash
 * permission check so it works under `bypassPermissions` too.
 *
 * Agents and terminals pick the shim up via PATH through
 * `~/.argus/conductor/current/bin` (see `conductor/current.ts`), so a version
 * switch reaches running shells too.
 */

import path from "node:path";
import { currentBinDir, readCurrentLink } from "../conductor/current";
import { getActiveConductorOverrideDir } from "../conductor/override";
import { resolveAssetPath } from "../tools/assets";

export function getConductorDir(): string {
  // A user-pinned version (installed under ~/.argus/conductor/<version>/) wins
  // over the bundled tree; falls back to bundled until/unless one is ready.
  return getActiveConductorOverrideDir() ?? resolveAssetPath("conductor");
}

export function getConductorBinDir(): string {
  return path.join(getConductorDir(), "bin");
}

/** The shim; its `.cmd` on Windows, so spawn it with `spawnCli`. */
export function getConductorBinPath(): string {
  const shim = path.join(getConductorBinDir(), "conductor");

  return process.platform === "win32" ? `${shim}.cmd` : shim;
}

/** The bin dir to put on PATH: `current/bin` while it points at the tree in use. */
export function getConductorPathDir(): string {
  return readCurrentLink() === path.resolve(getConductorDir())
    ? currentBinDir()
    : getConductorBinDir();
}
