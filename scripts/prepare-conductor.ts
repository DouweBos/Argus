/**
 * Installs @houwert/conductor into `native/conductor/` as a self-contained
 * directory the Mac host build can copy into the app's resources.
 *
 * Uses `npm install` (not pnpm) to create a flat node_modules layout with all
 * transitive dependencies resolved — no pnpm virtual store gymnastics needed.
 *
 * Run via: tsx scripts/prepare-conductor.ts
 * Also runs as part of `postinstall` alongside fetch-scrcpy-server.ts.
 *
 * The `native/conductor/` directory is gitignored (like `native/scrcpy-server/`).
 *
 * ## Local development against an unpublished conductor
 *
 * Set `CONDUCTOR_LOCAL` to a path (absolute, or relative to this repo root)
 * pointing at a local conductor CLI package directory — typically
 * `../conductor/packages/cli` when the two repos are siblings. The local
 * package will be installed via `npm install <dir>` so all transitive deps
 * resolve normally. Local-mode installs bypass the version cache so rebuilds
 * are always picked up.
 */

import { execFileSync } from "node:child_process";
import {
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  rmSync,
} from "node:fs";
import path from "node:path";
import { log } from "@argus/host/logger";
import {
  registryInstallArgs,
  writeShim as writeConductorShim,
} from "@argus/host/services/conductor/install";

// ---------------------------------------------------------------------------
// Configuration — bump this when upgrading conductor
// ---------------------------------------------------------------------------

const CONDUCTOR_VERSION = "0.35.0";

// ---------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------

const ROOT = path.resolve(import.meta.dirname, "..");

// npm is `npm.cmd` on Windows, which Node only runs through a shell, so quote args.
function npm(args: string[], timeout: number): void {
  const win = process.platform === "win32";
  execFileSync(
    win ? "npm.cmd" : "npm",
    win ? args.map((arg) => `"${arg}"`) : args,
    { shell: win, stdio: "inherit", cwd: ROOT, timeout },
  );
}

const OUT = path.join(ROOT, "native", "conductor");
const VERSION_FILE = path.join(OUT, ".version");

// ---------------------------------------------------------------------------
// Shim generation — the shim source lives in the shared install module so the
// build-time and runtime installers can never drift.
// ---------------------------------------------------------------------------

function writeShim(): void {
  writeConductorShim(OUT);
  log(
    `[prepare-conductor] Wrote conductor shim to ${path.join(OUT, "bin", "conductor")}`,
  );
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function resolveLocalPath(raw: string): string {
  const expanded = raw.startsWith("~")
    ? path.join(process.env.HOME ?? "", raw.slice(1))
    : raw;
  const resolved = path.isAbsolute(expanded)
    ? expanded
    : path.resolve(ROOT, expanded);
  if (!existsSync(path.join(resolved, "package.json"))) {
    throw new Error(`CONDUCTOR_LOCAL path has no package.json: ${resolved}`);
  }

  return resolved;
}

function installFromRegistry(): void {
  if (existsSync(VERSION_FILE)) {
    const existing = readFileSync(VERSION_FILE, "utf-8").trim();
    if (existing === CONDUCTOR_VERSION) {
      log(
        `[prepare-conductor] native/conductor/ already at v${CONDUCTOR_VERSION}, skipping install`,
      );
      writeShim();

      return;
    }
  }

  log(
    `[prepare-conductor] Installing conductor v${CONDUCTOR_VERSION} from registry into native/conductor/...`,
  );

  mkdirSync(OUT, { recursive: true });

  // Self-contained install with flat node_modules — same args the runtime
  // provisioner uses (see packages/host/src/services/conductor/install.ts).
  npm(registryInstallArgs(CONDUCTOR_VERSION, OUT), 60_000);

  writeFileSync(VERSION_FILE, CONDUCTOR_VERSION);
  writeShim();

  log(
    `[prepare-conductor] Done — native/conductor/ ready (v${CONDUCTOR_VERSION})`,
  );
}

function installFromLocal(sourceDir: string): void {
  log(`[prepare-conductor] Installing conductor from local path: ${sourceDir}`);

  mkdirSync(OUT, { recursive: true });

  // `npm install <dir>` copies the package into OUT/node_modules/@houwert/conductor
  // and resolves its dependencies flatly, just like the registry path — but it
  // skips the tarball fetch. `file:` specifiers in npm install from a directory
  // run the package's own `prepare` script (good: ensures `dist/` is built).
  npm(
    [
      "install",
      sourceDir,
      "--prefix",
      OUT,
      "--ignore-scripts",
      "--no-package-lock",
      "--install-links=true", // copy instead of symlink so the app bundles real files
    ],
    120_000,
  );

  // Drop the version marker — local builds aren't version-locked, so the next
  // run should always reinstall to pick up source changes.
  rmSync(VERSION_FILE, { force: true });
  writeShim();

  log(
    `[prepare-conductor] Done — native/conductor/ ready (local: ${sourceDir})`,
  );
}

function main(): void {
  const local = process.env.CONDUCTOR_LOCAL?.trim();
  if (local) {
    installFromLocal(resolveLocalPath(local));

    return;
  }

  installFromRegistry();
}

main();
