/**
 * Stage the Node host for Argus for Windows and Linux (the `:desktop` app,
 * which bundles it as an app resource; see docs/desktop-app.md):
 *
 *   host/
 *   ├── node(.exe)                   the pinned runtime (mise.toml)
 *   ├── argus-host.js, argus-agentd.js, argus-mcp-stdio.js, argus-cli.js
 *   ├── node_modules/node-pty        the addon for this platform
 *   └── resources/                   ARGUS_RESOURCES: conductor, scrcpy jar,
 *                                    emulator proto, docs, argus-web, rg(.exe),
 *                                    language-servers
 *
 *   tsx scripts/build-desktop-host.ts --platform win32-x64|linux-x64 --out <dir> [--skip-build] [--lean]
 *
 * node-pty and ripgrep are native and installed for the machine running
 * `pnpm install`, so this runs on the target platform: the release workflow
 * stages each one on its own runner. No simulator helpers and no codesign.
 *
 * An embedder runs it from its Argus checkout with `--lean` and adds its own
 * files to `--out` afterwards (see docs/desktop-kit.md).
 */

import fs from "node:fs";
import path from "node:path";
import {
  buildHost,
  SHARED_RESOURCES,
  stageHostFiles,
  type Target,
} from "./host-staging";

const PLATFORMS = ["win32-x64", "win32-arm64", "linux-x64", "linux-arm64"];

interface Options {
  target: Target;
  out: string;
  skipBuild: boolean;
  lean: boolean;
}

function parseArgs(argv: string[]): Options {
  const value = (flag: string) => {
    const i = argv.indexOf(flag);

    return i >= 0 ? (argv[i + 1] ?? null) : null;
  };
  const out = value("--out");
  const platform = value("--platform");
  if (!out || !platform) {
    throw new Error(
      `usage: build-desktop-host --platform ${PLATFORMS.join("|")} --out <dir>`,
    );
  }
  if (!PLATFORMS.includes(platform)) {
    throw new Error(`--platform must be one of ${PLATFORMS.join(", ")}`);
  }
  const current = `${process.platform}-${process.arch}`;
  if (platform !== current) {
    throw new Error(
      `staging ${platform} needs a ${platform} machine (this is ${current}): node-pty and ripgrep are native`,
    );
  }
  const [os, arch] = platform.split("-");

  return {
    target: { platform: os as NodeJS.Platform, arch },
    out: path.resolve(out),
    skipBuild: argv.includes("--skip-build"),
    lean: argv.includes("--lean"),
  };
}

function log(line: string): void {
  process.stdout.write(`[build-desktop-host] ${line}\n`);
}

/** A fresh copy every run: CI stages into a clean dir, and there is nothing to re-sign. */
function copy(src: string, dest: string): boolean {
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, { recursive: true, dereference: true });

  return true;
}

const options = parseArgs(process.argv.slice(2));
if (!options.skipBuild) {
  buildHost(options.lean);
}
fs.mkdirSync(options.out, { recursive: true });
const node = options.target.platform === "win32" ? "node.exe" : "node";
copy(fs.realpathSync(process.execPath), path.join(options.out, node));
stageHostFiles(options.out, {
  sync: copy,
  target: options.target,
  resources: SHARED_RESOURCES,
  lean: options.lean,
  log,
});
if (options.target.platform === "win32") {
  // The checkout's shim names the build machine's node; the bundle's runs the node.exe beside it (host/resources/conductor/bin).
  fs.writeFileSync(
    path.join(options.out, "resources/conductor/bin/conductor.cmd"),
    '@echo off\r\nsetlocal\r\n"%~dp0..\\..\\..\\node.exe" "%~dp0conductor" %*\r\n',
  );
}
log(`staged ${options.out}`);
