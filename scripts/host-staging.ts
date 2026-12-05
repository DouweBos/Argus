/**
 * What every desktop app bundles of the Node host, whatever the platform:
 * the dist-host bundles, node-pty, ripgrep, the language servers and the
 * resources the host resolves through `ARGUS_RESOURCES`. The platform scripts
 * (`build-mac-host.ts`, `build-desktop-host.ts`) add the runtime, their own
 * helpers and signing, and choose how files are copied.
 */

import * as esbuild from "esbuild";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

/** Mirror `src` into `dest`; true when anything changed. `byContent` for files rebuilt with the same bytes. */
export type Sync = (src: string, dest: string, byContent?: boolean) => boolean;

export interface Target {
  platform: NodeJS.Platform;
  arch: string;
}

export interface Resource {
  from: string;
  to: string;
  optional?: boolean;
}

/** Resources every platform ships; the Mac adds its simulator helpers. */
export const SHARED_RESOURCES: Resource[] = [
  { from: "native/scrcpy-server/scrcpy-server.jar", to: "scrcpy-server.jar" },
  {
    from: "native/emulator-proto/emulator_controller.proto",
    to: "emulator_controller.proto",
  },
  { from: "docs", to: "docs" },
  { from: "native/conductor", to: "conductor" },
  { from: "clients/argus-web/dist", to: "argus-web", optional: true },
];

const HOST_BUNDLES = [
  "argus-host.js",
  "argus-agentd.js",
  "argus-mcp-stdio.js",
  "argus-cli.js",
  "package.json",
];

const HOST_MODULES = path.join(ROOT, "packages/host/node_modules");

/**
 * Language servers that ship as many small modules, bundled to one file each
 * (`module` first: their UMD builds `require` dynamically, which esbuild can't
 * follow). Resolved by `services/lsp/servers.ts` under `language-servers/`.
 */
const LANGUAGE_SERVER_BUNDLES: Record<string, string> = {
  json: "vscode-langservers-extracted/lib/json-language-server/node/jsonServerMain.js",
  css: "vscode-langservers-extracted/lib/css-language-server/node/cssServerMain.js",
  html: "vscode-langservers-extracted/lib/html-language-server/node/htmlServerMain.js",
  yaml: "yaml-language-server/out/server/src/server.js",
};

/** `dist-host` and, unless `lean`, the web client the gateway serves. */
export function buildHost(lean: boolean): void {
  execFileSync(process.execPath, ["build-host.mjs"], {
    cwd: ROOT,
    stdio: "inherit",
  });
  // Build the web client once rather than ship an app whose web address answers 404.
  if (
    !lean &&
    !fs.existsSync(path.join(ROOT, "clients/argus-web/dist/index.html"))
  ) {
    execFileSync("pnpm", ["build:web-client"], {
      cwd: ROOT,
      stdio: "inherit",
      shell: process.platform === "win32",
    });
  }
}

/** Everything but the runtime: bundles, node-pty, code tools and resources. */
export function stageHostFiles(
  out: string,
  options: {
    sync: Sync;
    target: Target;
    resources: Resource[];
    lean: boolean;
    log: (line: string) => void;
  },
): boolean {
  const { sync, target } = options;
  let changed = false;
  for (const bundle of HOST_BUNDLES) {
    changed =
      sync(
        path.join(ROOT, "dist-host", bundle),
        path.join(out, bundle),
        true,
      ) || changed;
  }
  changed = stageNodePty(out, sync, target) || changed;
  if (!options.lean) {
    changed = stageCodeTools(out, sync, target) || changed;
  }
  for (const resource of options.resources) {
    if (options.lean && resource.optional) {
      continue;
    }
    const src = path.join(ROOT, resource.from);
    if (!fs.existsSync(src)) {
      if (resource.optional) {
        options.log(`skipping ${resource.from} (not built)`);
        continue;
      }
      throw new Error(`missing ${resource.from}`);
    }
    changed = sync(src, path.join(out, "resources", resource.to)) || changed;
  }

  return changed;
}

/** node-pty's JS and this target's addon: a prebuild, or the one compiled at install (Linux). */
function stageNodePty(out: string, sync: Sync, target: Target): boolean {
  const pty = fs.realpathSync(path.join(ROOT, "node_modules/node-pty"));
  const ptyOut = path.join(out, "node_modules/node-pty");
  let changed = sync(
    path.join(pty, "package.json"),
    path.join(ptyOut, "package.json"),
  );
  changed = sync(path.join(pty, "lib"), path.join(ptyOut, "lib")) || changed;
  const prebuild = `prebuilds/${target.platform}-${target.arch}`;
  if (fs.existsSync(path.join(pty, prebuild))) {
    return (
      sync(path.join(pty, prebuild), path.join(ptyOut, prebuild)) || changed
    );
  }
  const release = path.join(pty, "build/Release");
  const built = fs.existsSync(release)
    ? fs.readdirSync(release).filter((name) => name.endsWith(".node"))
    : [];
  if (built.length === 0) {
    throw new Error(`node-pty has no addon for ${prebuild}`);
  }
  for (const name of built) {
    changed =
      sync(
        path.join(release, name),
        path.join(ptyOut, "build/Release", name),
      ) || changed;
  }

  return changed;
}

/** ripgrep and the bundled language servers, as `services/code/bundled.ts` finds them. */
function stageCodeTools(out: string, sync: Sync, target: Target): boolean {
  const resources = path.join(out, "resources");
  const servers = path.join(resources, "language-servers");
  const rgPackage = fs.realpathSync(path.join(HOST_MODULES, "@vscode/ripgrep"));
  const rg = target.platform === "win32" ? "rg.exe" : "rg";
  let changed = sync(
    path.join(
      path.dirname(rgPackage),
      `ripgrep-${target.platform}-${target.arch}`,
      "bin",
      rg,
    ),
    path.join(resources, rg),
  );
  const tsls = fs.realpathSync(
    path.join(HOST_MODULES, "typescript-language-server"),
  );
  for (const file of ["package.json", "lib/cli.mjs"]) {
    changed =
      sync(
        path.join(tsls, file),
        path.join(servers, "typescript-language-server", file),
      ) || changed;
  }
  const typescript = fs.realpathSync(
    path.join(HOST_MODULES, "bundled-typescript"),
  );
  for (const entry of ["package.json", "lib"]) {
    changed =
      sync(
        path.join(typescript, entry),
        path.join(servers, "typescript", entry),
      ) || changed;
  }
  changed =
    sync(
      path.join(HOST_MODULES, "yaml-language-server/l10n"),
      path.join(servers, "yaml-l10n"),
    ) || changed;

  const built = path.join(ROOT, "dist-host/language-servers");
  for (const [name, entry] of Object.entries(LANGUAGE_SERVER_BUNDLES)) {
    esbuild.buildSync({
      entryPoints: [path.join(HOST_MODULES, entry)],
      outfile: path.join(built, `${name}.js`),
      bundle: true,
      platform: "node",
      target: "node22",
      format: "cjs",
      mainFields: ["module", "main"],
      logLevel: "warning",
    });
    changed =
      sync(
        path.join(built, `${name}.js`),
        path.join(servers, `${name}.js`),
        true,
      ) || changed;
  }

  return changed;
}
