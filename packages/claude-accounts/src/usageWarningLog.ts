/**
 * Which usage windows were already warned about, in `<dataDir>/usage-warnings.json`,
 * so a restart inside the same window doesn't warn again.
 */

import type { FiredWarnings } from "./usageWarnings";
import { warn } from "@argus/host-kit";
import fs from "node:fs";
import path from "node:path";
import { accountsConfig } from "./config";

function logPath(): string {
  return path.join(accountsConfig().dataDir(), "usage-warnings.json");
}

export function loadFiredWarnings(): FiredWarnings {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(logPath(), "utf8"));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as FiredWarnings;
    }
  } catch {
    // Missing or unreadable: nothing was warned about yet.
  }

  return {};
}

export function saveFiredWarnings(fired: FiredWarnings): void {
  const file = logPath();
  const tmp = `${file}.tmp`;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(fired, null, 2));
    fs.renameSync(tmp, file);
  } catch (e) {
    warn(`[usage] could not save usage warnings: ${String(e)}`);
  }
}
