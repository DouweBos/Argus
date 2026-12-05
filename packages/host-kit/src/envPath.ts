import { execFileSync } from "node:child_process";
import path from "node:path";

type Env = Record<string, string | undefined>;

function delimiterFor(platform: NodeJS.Platform): string {
  return platform === "win32" ? path.win32.delimiter : path.posix.delimiter;
}

/**
 * The key `env` keeps its PATH under. Windows spells it `Path`, and a copy of
 * `process.env` loses the case-insensitive lookup, so `env.PATH` misses it.
 */
export function envPathKey(
  env: Env,
  platform: NodeJS.Platform = process.platform,
): string {
  if (platform !== "win32") {
    return "PATH";
  }

  return Object.keys(env).find((k) => k.toUpperCase() === "PATH") ?? "Path";
}

/** PATH's entries, empty ones dropped. */
export function envPathEntries(
  env: Env,
  platform: NodeJS.Platform = process.platform,
): string[] {
  return (env[envPathKey(env, platform)] ?? "")
    .split(delimiterFor(platform))
    .filter(Boolean);
}

/** Put `dir` in front of `env`'s PATH, in place. */
export function prependEnvPath(
  env: Env,
  dir: string,
  platform: NodeJS.Platform = process.platform,
): void {
  const key = envPathKey(env, platform);
  env[key] = `${dir}${delimiterFor(platform)}${env[key] ?? ""}`;
}

/** Add `dirs` missing from `env`'s PATH at its end, in place; returns those added. */
export function appendEnvPath(
  env: Env,
  dirs: readonly string[],
  platform: NodeJS.Platform = process.platform,
): string[] {
  const key = envPathKey(env, platform);
  const fold = (d: string): string =>
    platform === "win32" ? d.toLowerCase() : d;
  const current = (env[key] ?? "").split(delimiterFor(platform));
  const seen = new Set(current.map(fold));
  const added: string[] = [];
  for (const dir of dirs) {
    if (dir && !seen.has(fold(dir))) {
      seen.add(fold(dir));
      added.push(dir);
    }
  }
  if (added.length > 0) {
    env[key] = [...current, ...added].join(delimiterFor(platform));
  }

  return added;
}

/** The value of `reg query … /v Path`, `%VAR%`s expanded from `env`. */
export function parseRegPath(stdout: string, env: Env): string | null {
  const match = /^\s*Path\s+REG_(?:EXPAND_)?SZ\s+(.*)$/im.exec(stdout);
  if (!match?.[1]) {
    return null;
  }

  return match[1].trim().replace(/%([^%]+)%/g, (whole, name: string) => {
    const key = Object.keys(env).find(
      (k) => k.toUpperCase() === name.toUpperCase(),
    );

    return key ? (env[key] ?? whole) : whole;
  });
}

const REG_PATHS = [
  "HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment",
  "HKCU\\Environment",
];

/**
 * The machine then user PATH as the registry has it now, which an app
 * started before an install (or by Explorer) doesn't see. Windows only.
 */
export function readRegistryPath(env: Env = process.env): string[] {
  const dirs: string[] = [];
  for (const key of REG_PATHS) {
    try {
      const stdout = execFileSync("reg", ["query", key, "/v", "Path"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        windowsHide: true,
        timeout: 5000,
      });
      dirs.push(
        ...(parseRegPath(stdout, env) ?? "")
          .split(path.win32.delimiter)
          .filter(Boolean),
      );
    } catch {
      // Missing value or no reg.exe.
    }
  }

  return dirs;
}
