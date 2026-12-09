/**
 * Where a runner's newest version comes from, and what installs it: the same
 * channel it was installed from, so Argus never offers a version that
 * channel can't deliver.
 */

import type { UpdatableRunner } from "./catalog";
import type { InstallInfo } from "./installMethod";
import {
  execFileCli,
  prependEnvPath,
  resolveExecutable,
} from "@argus/host-kit";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { extractVersion } from "./version";

const PROBE_TIMEOUT_MS = 20_000;

/** The CLI's own `--version`; null when it won't say. */
export async function installedVersion(
  binPath: string,
): Promise<string | null> {
  try {
    const { stdout, stderr } = await execFileCli(binPath, ["--version"], {
      timeout: PROBE_TIMEOUT_MS,
    });

    return extractVersion(stdout) ?? extractVersion(stderr);
  } catch {
    return null;
  }
}

/** Claude Code follows its `stable` channel when its settings say so. */
export function distTag(runner: UpdatableRunner): string {
  if (runner.id !== "claude-code") {
    return "latest";
  }
  const dir =
    process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), ".claude");
  try {
    const settings = JSON.parse(
      fs.readFileSync(path.join(dir, "settings.json"), "utf8"),
    ) as { autoUpdatesChannel?: unknown };

    return settings.autoUpdatesChannel === "stable" ? "stable" : "latest";
  } catch {
    return "latest";
  }
}

/** A dist-tags object's entry for `tag`, falling back to `latest`. */
export function pickDistTag(tags: unknown, tag: string): string | null {
  if (!tags || typeof tags !== "object") {
    return null;
  }
  const record = tags as Record<string, unknown>;
  const hit = record[tag] ?? record.latest;

  return typeof hit === "string" ? hit : null;
}

async function registryDistTags(pkg: string): Promise<unknown> {
  const res = await fetch(
    `https://registry.npmjs.org/-/package/${pkg.replace("/", "%2f")}/dist-tags`,
    { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) },
  );
  if (!res.ok) {
    throw new Error(`registry answered ${res.status}`);
  }

  return res.json();
}

/** `npm view`, which honours the user's registry; the public registry when npm can't answer. */
async function npmDistTags(
  pkg: string,
  manager: string | null,
): Promise<unknown> {
  const npm = manager ?? (await resolveExecutable("npm"));
  if (npm) {
    try {
      const { stdout } = await execFileCli(
        npm,
        ["view", pkg, "dist-tags", "--json"],
        { timeout: PROBE_TIMEOUT_MS, env: managerEnv(npm) },
      );

      return JSON.parse(stdout);
    } catch {
      // Fall through to the registry.
    }
  }

  return registryDistTags(pkg);
}

/** A cask's version drops its `,build` suffix. */
export function brewVersion(json: unknown, cask: boolean): string | null {
  const info = json as {
    casks?: { version?: unknown }[];
    formulae?: { versions?: { stable?: unknown } }[];
  };
  const raw = cask
    ? info.casks?.[0]?.version
    : info.formulae?.[0]?.versions?.stable;

  return typeof raw === "string" ? (raw.split(",")[0] ?? null) : null;
}

async function brewBin(install: InstallInfo): Promise<string | null> {
  return install.manager ?? resolveExecutable("brew");
}

export async function latestVersion(
  runner: UpdatableRunner,
  install: InstallInfo,
): Promise<string | null> {
  try {
    if (install.method === "homebrew") {
      const brew = await brewBin(install);
      if (!brew) {
        return null;
      }
      const { stdout } = await execFileCli(
        brew,
        [
          "info",
          "--json=v2",
          install.cask ? "--cask" : "--formula",
          install.pkg,
        ],
        { timeout: PROBE_TIMEOUT_MS, env: managerEnv(brew) },
      );

      return brewVersion(JSON.parse(stdout), install.cask);
    }
    if (!install.pkg) {
      return null;
    }
    const tags =
      install.method === "npm"
        ? await npmDistTags(install.pkg, install.manager)
        : await registryDistTags(install.pkg);

    return pickDistTag(tags, distTag(runner));
  } catch {
    return null;
  }
}

export interface UpdateCommand {
  command: string;
  args: string[];
}

/** What installs the newest version; null when the package manager isn't on PATH. */
export async function updateCommand(
  runner: UpdatableRunner,
  install: InstallInfo,
  binPath: string,
): Promise<UpdateCommand | null> {
  const spec = `${install.pkg}@${distTag(runner)}`;
  switch (install.method) {
    case "native":
      return { command: binPath, args: ["update"] };
    case "homebrew": {
      const brew = await brewBin(install);

      return brew
        ? {
            command: brew,
            args: install.cask
              ? ["upgrade", "--cask", install.pkg]
              : ["upgrade", install.pkg],
          }
        : null;
    }
    case "npm": {
      const npm = install.manager ?? (await resolveExecutable("npm"));

      return npm ? { command: npm, args: ["install", "-g", spec] } : null;
    }
    case "pnpm": {
      const pnpm = install.manager ?? (await resolveExecutable("pnpm"));

      return pnpm ? { command: pnpm, args: ["add", "-g", spec] } : null;
    }
    case "bun": {
      const bun = install.manager ?? (await resolveExecutable("bun"));

      return bun ? { command: bun, args: ["add", "-g", spec] } : null;
    }
  }
}

/** The manager's own dir first, so `npm`'s `#!/usr/bin/env node` finds the node beside it. */
export function managerEnv(manager: string): NodeJS.ProcessEnv {
  const env = { ...process.env };
  prependEnvPath(env, path.dirname(manager));

  return env;
}
