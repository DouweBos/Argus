/**
 * Pack a Compose desktop app image (`createReleaseDistributable`) into an
 * MSIX for the Microsoft Store, which signs and delivers it. Unsigned: it
 * only installs through the Store. Runs on Windows, with the SDK's makeappx.
 *
 *   tsx scripts/desktop/build-msix.ts --app-image <dir with Argus.exe> --version 0.86.0 --out Argus.msix
 *     [--name Argus] [--description "…"] [--icon icon.png]
 *
 * The defaults are Argus's; `--name` is also the executable (`<name>.exe`).
 * The identity comes from Partner Center (Product identity):
 * MS_STORE_IDENTITY_NAME, MS_STORE_PUBLISHER (`CN=…`) and MS_STORE_PUBLISHER_DISPLAY_NAME.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { writeIcon } from "./icon";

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

function env(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set`);
  }

  return value;
}

function xml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** The newest Windows SDK's x64 makeappx. */
function makeappx(): string {
  const bin = "C:\\Program Files (x86)\\Windows Kits\\10\\bin";
  const versions = fs
    .readdirSync(bin)
    .filter((name) => /^10\./.test(name))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  for (const version of versions.reverse()) {
    const exe = path.join(bin, version, "x64", "makeappx.exe");
    if (fs.existsSync(exe)) {
      return exe;
    }
  }
  throw new Error(`no makeappx.exe under ${bin}`);
}

const name = option("--name", "Argus");
const description = option(
  "--description",
  "Agentic IDE for front-end development",
);
const icon = process.argv.includes("--icon")
  ? path.resolve(arg("--icon"))
  : undefined;
const appImage = path.resolve(arg("--app-image"));
const out = path.resolve(arg("--out"));
// The Store wants four numeric parts with the last one 0.
const version = `${arg("--version").replace(/-.*$/, "")}.0`;

const staging = `${out}.d`;
fs.rmSync(staging, { recursive: true, force: true });
fs.cpSync(appImage, staging, { recursive: true });
for (const [asset, size] of [
  ["StoreLogo", 50],
  ["Square44x44Logo", 44],
  ["Square150x150Logo", 150],
] as const) {
  writeIcon(size, path.join(staging, "Assets", `${asset}.png`), icon);
}
fs.writeFileSync(
  path.join(staging, "AppxManifest.xml"),
  `<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
  xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
  xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
  IgnorableNamespaces="uap rescap">
  <Identity Name="${xml(env("MS_STORE_IDENTITY_NAME"))}" Publisher="${xml(env("MS_STORE_PUBLISHER"))}" Version="${version}" ProcessorArchitecture="${process.arch === "arm64" ? "arm64" : "x64"}" />
  <Properties>
    <DisplayName>${xml(name)}</DisplayName>
    <PublisherDisplayName>${xml(env("MS_STORE_PUBLISHER_DISPLAY_NAME"))}</PublisherDisplayName>
    <Logo>Assets\\StoreLogo.png</Logo>
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.17763.0" MaxVersionTested="10.0.26100.0" />
  </Dependencies>
  <Resources>
    <Resource Language="en-us" />
  </Resources>
  <Applications>
    <Application Id="${xml(name.replace(/[^A-Za-z0-9.]/g, ""))}" Executable="${xml(name)}.exe" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="${xml(name)}" Description="${xml(description)}"
        BackgroundColor="transparent" Square150x150Logo="Assets\\Square150x150Logo.png" Square44x44Logo="Assets\\Square44x44Logo.png" />
    </Application>
  </Applications>
  <Capabilities>
    <rescap:Capability Name="runFullTrust" />
  </Capabilities>
</Package>
`,
);
execFileSync(makeappx(), ["pack", "/o", "/d", staging, "/p", out], {
  stdio: "inherit",
});
fs.rmSync(staging, { recursive: true, force: true });
process.stdout.write(`[build-msix] ${out}\n`);
