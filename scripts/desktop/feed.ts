/**
 * Write the desktop app's update feed for a release: `desktop-<channel>.json`,
 * which argus.houwert.dev/updates/ serves to the in-app updater.
 *
 *   tsx scripts/desktop/feed.ts --version 0.86.0 --build 2042 --channel production --dir release-dist [--notes release-notes-windows.md]
 *
 * Packages are found in `--dir` by their release names; one missing is left out.
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

interface DesktopFeed {
  version: string;
  build: number;
  notes: string;
  packages: Partial<
    Record<
      "appimage" | "deb" | "msi",
      { url: string; sha256: string; size: number }
    >
  >;
}

const UPDATES = "https://argus.houwert.dev/updates/";

/** The file names the release workflow gives each package. */
function packageNames(
  version: string,
): Record<keyof DesktopFeed["packages"], string> {
  return {
    msi: `Argus-${version}-x64.msi`,
    deb: `Argus-${version}-amd64.deb`,
    appimage: `Argus-${version}-x86_64.AppImage`,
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

const feed: DesktopFeed = {
  version,
  build: Number(required("--build")),
  notes:
    notesFile && fs.existsSync(notesFile)
      ? fs.readFileSync(notesFile, "utf8").trim()
      : "",
  packages: {},
};
for (const [kind, name] of Object.entries(packageNames(version))) {
  const file = path.join(dir, name);
  if (!fs.existsSync(file)) {
    continue;
  }
  const bytes = fs.readFileSync(file);
  feed.packages[kind as keyof DesktopFeed["packages"]] = {
    url: UPDATES + encodeURIComponent(name),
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
