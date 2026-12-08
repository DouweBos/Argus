import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

function lookup(platform: NodeJS.Platform): string {
  return platform === "win32" ? "where" : "which";
}

/**
 * The hit to use from `which`/`where` output. `where claude` also lists npm's
 * extensionless sh script, which Windows can't run, so take the first hit
 * with a `PATHEXT` extension there.
 */
export function pickResolved(
  stdout: string,
  platform: NodeJS.Platform = process.platform,
  pathext: string = process.env.PATHEXT ?? ".COM;.EXE;.BAT;.CMD",
): string | null {
  const hits = stdout
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (platform === "win32") {
    const exts = pathext.toLowerCase().split(";").filter(Boolean);
    const runnable = hits.find((h) =>
      exts.includes(path.win32.extname(h).toLowerCase()),
    );

    return runnable ?? hits[0] ?? null;
  }

  return hits[0] ?? null;
}

/** An absolute `name` as is when it's runnable: `where` can't look one up. */
function absoluteExecutable(
  name: string,
  platform: NodeJS.Platform,
): string | null | undefined {
  const paths = platform === "win32" ? path.win32 : path.posix;
  if (!paths.isAbsolute(name)) {
    return undefined;
  }
  try {
    fs.accessSync(name, fs.constants.X_OK);

    return fs.statSync(name).isFile() ? name : null;
  } catch {
    return null;
  }
}

/**
 * Absolute path of `name` on PATH (`which`, or `where` on Windows), or null.
 * A non-zero exit means "not on PATH", not a failure of the probe.
 */
export async function resolveExecutable(
  name: string,
  platform: NodeJS.Platform = process.platform,
): Promise<string | null> {
  const absolute = absoluteExecutable(name, platform);
  if (absolute !== undefined) {
    return absolute;
  }
  try {
    const { stdout } = await promisify(execFile)(lookup(platform), [name], {
      windowsHide: true,
    });

    return pickResolved(stdout, platform);
  } catch {
    return null;
  }
}

/** {@link resolveExecutable}, blocking. */
export function resolveExecutableSync(
  name: string,
  platform: NodeJS.Platform = process.platform,
): string | null {
  const absolute = absoluteExecutable(name, platform);
  if (absolute !== undefined) {
    return absolute;
  }
  try {
    const stdout = execFileSync(lookup(platform), [name], {
      stdio: ["ignore", "pipe", "ignore"],
      windowsHide: true,
    }).toString();

    return pickResolved(stdout, platform);
  } catch {
    return null;
  }
}
