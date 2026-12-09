/**
 * The last icon scan of each project, kept next to its sessions in
 * `$ARGUS_HOME/projects/<key>/icon.json`, so a restart shows the icon at once
 * and only scans again when the answer is a day old.
 */

import fs from "node:fs";
import path from "node:path";
import { createLogger } from "@argus/host/logger";
import { projectDataDir } from "../session/metadata";

const log = createLogger("projectIcon");

/**
 * Bump when the detection rules change, so every project is scanned again
 * (its saved icon still shows until the new answer lands).
 */
export const ICON_SCAN_VERSION = 2;

export interface SavedIcon {
  version: number;
  /** Base64 PNG, or null when nothing qualified. */
  icon: string | null;
  /** Epoch ms of the scan. */
  checked_at: number;
}

function iconPath(repoRoot: string): string {
  return path.join(projectDataDir(repoRoot), "icon.json");
}

/** The saved scan, or null when there's none or it can't be read. */
export function loadSavedIcon(repoRoot: string): SavedIcon | null {
  try {
    const parsed = JSON.parse(
      fs.readFileSync(iconPath(repoRoot), "utf8"),
    ) as Partial<SavedIcon>;
    if (
      typeof parsed.checked_at !== "number" ||
      (parsed.icon !== null && typeof parsed.icon !== "string")
    ) {
      return null;
    }

    return {
      version: typeof parsed.version === "number" ? parsed.version : 0,
      icon: parsed.icon,
      checked_at: parsed.checked_at,
    };
  } catch {
    return null;
  }
}

export function saveIcon(repoRoot: string, saved: SavedIcon): void {
  const target = iconPath(repoRoot);
  const tmp = `${target}.tmp`;
  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(saved), "utf8");
    fs.renameSync(tmp, target);
  } catch (err) {
    // Only costs a rescan next launch.
    log.warn("couldn't save the project icon", { error: String(err) });
  }
}
