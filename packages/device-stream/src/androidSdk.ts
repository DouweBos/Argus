import os from "node:os";
import path from "node:path";

/**
 * Common default Android SDK roots per platform. Checked when
 * `$ANDROID_HOME` / `$ANDROID_SDK_ROOT` aren't set — the typical case for an
 * app launched outside a shell, whose env doesn't carry them.
 */
export function defaultAndroidSdkRoots(
  home: string = os.homedir(),
  platform: NodeJS.Platform = process.platform,
): string[] {
  if (platform === "darwin") {
    return [path.join(home, "Library", "Android", "sdk")];
  }
  if (platform === "win32") {
    const localAppData =
      process.env.LOCALAPPDATA ?? path.join(home, "AppData", "Local");

    return [path.join(localAppData, "Android", "Sdk")];
  }

  return [path.join(home, "Android", "Sdk")];
}

/** An SDK tool's file name: `adb.exe` on Windows. */
export function androidToolFile(
  binary: string,
  platform: NodeJS.Platform = process.platform,
): string {
  return platform === "win32" ? `${binary}.exe` : binary;
}

/** SDK roots to search: the env's first, then the platform's defaults. */
export function androidSdkRoots(
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const envRoot = env.ANDROID_HOME ?? env.ANDROID_SDK_ROOT;

  return [...(envRoot ? [envRoot] : []), ...defaultAndroidSdkRoots()];
}
