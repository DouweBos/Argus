import type { RunnerInstallMethod } from "@argus/remote-protocol";
import path from "node:path";

/** How a runner's CLI got onto this computer, and what updates it. */
export interface InstallInfo {
  method: RunnerInstallMethod;
  /** The npm package, or the Homebrew formula or cask. */
  pkg: string;
  /** Homebrew only: a cask rather than a formula. */
  cask: boolean;
  /** The package manager next to the install (`brew`, `npm`, `bun`); null looks it up on PATH. */
  manager: string | null;
}

export interface DetectInput {
  /** The binary as PATH resolves it. */
  binPath: string;
  /** `binPath` with every symlink followed. */
  realPath: string;
  /** The runner's npm package, when it ships on npm. */
  npmPackage: string | null;
  /** The CLI updates itself (`claude update`) when installed natively. */
  selfUpdates: boolean;
  home: string;
  platform: NodeJS.Platform;
  exists: (p: string) => boolean;
}

function pathApi(platform: NodeJS.Platform): path.PlatformPath {
  return platform === "win32" ? path.win32 : path.posix;
}

/** Forward slashes, lower-cased on Windows, so one pattern matches every platform. */
function norm(p: string, platform: NodeJS.Platform): string {
  const slashed = p.replace(/\\/g, "/");

  return platform === "win32" ? slashed.toLowerCase() : slashed;
}

/** The slice of `original` before `marker` in its normalized form; the two have equal lengths. */
function before(original: string, normalized: string, marker: string): string {
  return original.slice(0, normalized.indexOf(marker));
}

function homebrew(input: DetectInput): InstallInfo | null {
  const real = norm(input.realPath, input.platform);
  const match = /\/(Caskroom|Cellar)\/([^/]+)\//i.exec(real);
  if (!match) {
    return null;
  }
  const prefix = before(input.realPath, real, match[0]);
  const brew = pathApi(input.platform).join(prefix, "bin", "brew");

  return {
    method: "homebrew",
    pkg: match[2]!,
    cask: match[1]!.toLowerCase() === "caskroom",
    manager: input.exists(brew) ? brew : null,
  };
}

function isNative(input: DetectInput): boolean {
  if (!input.selfUpdates) {
    return false;
  }
  const real = norm(input.realPath, input.platform);
  const home = norm(input.home, input.platform);
  const localBin = norm(
    pathApi(input.platform).join(input.home, ".local", "bin"),
    input.platform,
  );

  return (
    real.startsWith(`${home}/.local/share/claude/`) ||
    real.startsWith(`${home}/.claude/local/`) ||
    norm(pathApi(input.platform).dirname(input.binPath), input.platform) ===
      localBin
  );
}

function nodeGlobal(input: DetectInput): InstallInfo | null {
  const pkg = input.npmPackage;
  if (!pkg) {
    return null;
  }
  const api = pathApi(input.platform);
  const real = norm(input.realPath, input.platform);
  const marker = norm(`/node_modules/${pkg}/`, input.platform);
  const at = real.indexOf(marker);
  if (at < 0) {
    // npm's Windows shims sit beside the node_modules they launch.
    const dir = api.dirname(input.binPath);
    if (
      input.platform === "win32" &&
      input.exists(api.join(dir, "node_modules", pkg))
    ) {
      const npm = api.join(dir, "npm.cmd");

      return {
        method: "npm",
        pkg,
        cask: false,
        manager: input.exists(npm) ? npm : null,
      };
    }

    return null;
  }
  if (real.includes("/.bun/install/global/")) {
    const bun = api.join(
      input.home,
      ".bun",
      "bin",
      input.platform === "win32" ? "bun.exe" : "bun",
    );

    return {
      method: "bun",
      pkg,
      cask: false,
      manager: input.exists(bun) ? bun : null,
    };
  }
  if (real.includes("/pnpm/")) {
    return { method: "pnpm", pkg, cask: false, manager: null };
  }
  let npm: string | null = null;
  if (input.platform === "win32") {
    npm = api.join(before(input.realPath, real, marker), "npm.cmd");
  } else if (real.includes("/lib/node_modules/")) {
    npm = api.join(
      before(input.realPath, real, "/lib/node_modules/"),
      "bin",
      "npm",
    );
  }

  return {
    method: "npm",
    pkg,
    cask: false,
    manager: npm && input.exists(npm) ? npm : null,
  };
}

/** Null when it came from somewhere Argus can't tell or can't update. */
export function detectInstallMethod(input: DetectInput): InstallInfo | null {
  const brew = homebrew(input);
  if (brew) {
    return brew;
  }
  if (isNative(input)) {
    return {
      method: "native",
      pkg: input.npmPackage ?? "",
      cask: false,
      manager: null,
    };
  }

  return nodeGlobal(input);
}
