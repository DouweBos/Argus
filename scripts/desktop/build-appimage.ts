/**
 * Wrap a Compose desktop app image (`createReleaseDistributable`) in an
 * AppImage. Unsigned: Linux doesn't need it. Runs on Linux.
 *
 *   tsx scripts/desktop/build-appimage.ts --app-image <dir with bin/Argus> --out Argus-x86_64.AppImage
 *     [--name Argus] [--id argus] [--comment "…"] [--categories "Development;IDE;"] [--icon icon.png]
 *
 * The defaults are Argus's; an embedder passes its own name (the launcher in
 * `bin/`), id (the .desktop file and icon), comment, categories and icon.
 * APPIMAGETOOL overrides where appimagetool comes from (a path or a URL).
 * The AppImage is for the machine it's built on: x86_64 or aarch64.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { writeIcon } from "./icon";

const ARCH = process.arch === "arm64" ? "aarch64" : "x86_64";
const APPIMAGETOOL_URL = `https://github.com/AppImage/appimagetool/releases/download/continuous/appimagetool-${ARCH}.AppImage`;

function arg(flag: string): string {
  const i = process.argv.indexOf(flag);
  const value = i >= 0 ? process.argv[i + 1] : undefined;
  if (!value) {
    throw new Error(`${flag} is required`);
  }

  return value;
}

function option(flag: string, fallback: string): string {
  const i = process.argv.indexOf(flag);

  return (i >= 0 ? process.argv[i + 1] : undefined) ?? fallback;
}

async function appimagetool(dir: string): Promise<string> {
  const source = process.env.APPIMAGETOOL ?? APPIMAGETOOL_URL;
  if (!/^https?:/.test(source)) {
    return source;
  }
  const res = await fetch(source);
  if (!res.ok) {
    throw new Error(`appimagetool download failed: ${res.status}`);
  }
  const tool = path.join(dir, "appimagetool");
  fs.writeFileSync(tool, Buffer.from(await res.arrayBuffer()));
  fs.chmodSync(tool, 0o755);

  return tool;
}

const name = option("--name", "Argus");
const id = option("--id", "argus");
const comment = option("--comment", "Agentic IDE for front-end development");
const categories = option("--categories", "Development;IDE;");
const icon = process.argv.includes("--icon")
  ? path.resolve(arg("--icon"))
  : undefined;
const appImage = path.resolve(arg("--app-image"));
const out = path.resolve(arg("--out"));
const appDir = `${out}.AppDir`;
fs.rmSync(appDir, { recursive: true, force: true });
fs.cpSync(appImage, path.join(appDir, "usr"), { recursive: true });
fs.writeFileSync(
  path.join(appDir, "AppRun"),
  `#!/bin/sh\nexec "$(dirname "$(readlink -f "$0")")/usr/bin/${name}" "$@"\n`,
  { mode: 0o755 },
);
fs.writeFileSync(
  path.join(appDir, `${id}.desktop`),
  [
    "[Desktop Entry]",
    "Type=Application",
    `Name=${name}`,
    `Comment=${comment}`,
    `Exec=${name}`,
    `Icon=${id}`,
    `Categories=${categories}`,
    "",
  ].join("\n"),
);
writeIcon(256, path.join(appDir, `${id}.png`), icon);

const tool = await appimagetool(path.dirname(out));
// The runner has no FUSE; the tool unpacks itself instead.
execFileSync(tool, ["--appimage-extract-and-run", appDir, out], {
  stdio: "inherit",
  env: { ...process.env, ARCH },
});
fs.rmSync(appDir, { recursive: true, force: true });
process.stdout.write(`[build-appimage] ${out}\n`);
