/**
 * Write the desktop app's update feed for a release: `desktop-<channel>.json`,
 * which argus.houwert.dev/updates/ serves to the in-app updater.
 *
 *   tsx scripts/desktop/feed.ts --version 0.86.0 --build 2042 --channel production --dir release-dist [--notes release-notes-windows.md]
 *     [--name Argus] [--updates https://argus.houwert.dev/updates/]
 *
 * An embedder passes its own package name prefix and the folder its feed and
 * packages are served from; the defaults are Argus's.
 * Packages are found in `--dir` by their release names; one missing is left out.
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

interface DesktopFeed {
  version: string;
  build: number;
  notes: string;
  /** x64 under `msi`/`deb`/`appimage`, ARM64 under `<kind>-arm64` (desktop-kit's `PackageKind.feedKey`). */
  packages: Record<string, { url: string; sha256: string; size: number }>;
}

/** The file names the release workflow gives each package. */
function packageNames(name: string, version: string): Record<string, string> {
  return {
    msi: `${name}-${version}-x64.msi`,
    deb: `${name}-${version}-amd64.deb`,
    appimage: `${name}-${version}-x86_64.AppImage`,
    "msi-arm64": `${name}-${version}-arm64.msi`,
    "deb-arm64": `${name}-${version}-arm64.deb`,
    "appimage-arm64": `${name}-${version}-aarch64.AppImage`,
  };
}

function arg(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);

  return i >= 0 ? process.argv[i + 1] : undefined;
}

function required(flag: string): string {
  const value = arg(flag);
  if (!value) {
    throw new Error(`${flag} is required`);
  }

  return value;
}

const version = required("--version");
const channel = required("--channel");
const dir = path.resolve(required("--dir"));
const notesFile = arg("--notes");
const name = arg("--name") ?? "Argus";
const updates = (
  arg("--updates") ?? "https://argus.houwert.dev/updates"
).replace(/\/?$/, "/");

const feed: DesktopFeed = {
  version,
  build: Number(required("--build")),
  notes:
    notesFile && fs.existsSync(notesFile)
      ? fs.readFileSync(notesFile, "utf8").trim()
      : "",
  packages: {},
};
for (const [kind, fileName] of Object.entries(packageNames(name, version))) {
  const file = path.join(dir, fileName);
  if (!fs.existsSync(file)) {
    continue;
  }
  const bytes = fs.readFileSync(file);
  feed.packages[kind] = {
    url: updates + encodeURIComponent(fileName),
    sha256: createHash("sha256").update(bytes).digest("hex"),
    size: bytes.length,
  };
}
if (Object.keys(feed.packages).length === 0) {
  throw new Error(`no desktop packages for ${version} in ${dir}`);
}
const feedChannel = channel === "production" ? "latest" : channel;
const out = path.join(dir, `desktop-${feedChannel}.json`);
fs.writeFileSync(out, `${JSON.stringify(feed, null, 2)}\n`);
process.stdout.write(`[desktop-feed] ${out}\n`);
