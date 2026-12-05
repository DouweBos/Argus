import fs from "node:fs";

/**
 * `symlinkSync`, except Windows without Developer Mode refuses symlinks
 * (EPERM): a directory becomes a junction, a file a copy.
 */
export function linkPath(
  target: string,
  linkAt: string,
  platform: NodeJS.Platform = process.platform,
): void {
  try {
    fs.symlinkSync(target, linkAt);
  } catch (e) {
    if (platform !== "win32" || (e as NodeJS.ErrnoException).code !== "EPERM") {
      throw e;
    }
    if (fs.statSync(target).isDirectory()) {
      fs.symlinkSync(target, linkAt, "junction");
    } else {
      fs.copyFileSync(target, linkAt);
    }
  }
}
