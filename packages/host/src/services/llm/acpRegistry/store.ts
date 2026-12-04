/**
 * Agents added from the ACP Registry, at `$ARGUS_HOME/registry-runners.json`.
 * Each one becomes a runner with the id `registry:<registry id>`.
 */

import type { RegistryDistributionKind } from "./schema";
import fs from "node:fs";
import path from "node:path";
import { warn } from "@argus/host/logger";
import { argusHomeDir } from "../../../lib/argusHome";

export const REGISTRY_RUNNER_ID_PREFIX = "registry:";

export interface InstalledRegistryAgent {
  registryId: string;
  name: string;
  version: string;
  distribution: RegistryDistributionKind;
  /** Absolute path of a downloaded binary, or `npx` / `uvx`. */
  command: string;
  args: string[];
  env: Record<string, string>;
  /** SHA-256 of the downloaded archive; null for npx/uvx. */
  sha256: string | null;
  /** The registry gave a checksum and the download matched it. */
  verified: boolean;
  license: string | null;
  repository: string | null;
  /** The registry's `icon.svg`, when it converts to a runner mark. */
  iconSvg?: string | null;
  installedAt: number;
}

export function registryRunnerId(registryId: string): string {
  return `${REGISTRY_RUNNER_ID_PREFIX}${registryId}`;
}

export function isRegistryRunnerId(runnerId: string): boolean {
  return runnerId.startsWith(REGISTRY_RUNNER_ID_PREFIX);
}

function filePath(): string {
  return path.join(argusHomeDir(), "registry-runners.json");
}

export function listInstalledAgents(): InstalledRegistryAgent[] {
  let raw: string;
  try {
    raw = fs.readFileSync(filePath(), "utf8");
  } catch {
    return [];
  }
  try {
    const parsed = JSON.parse(raw) as { agents?: unknown };

    return Array.isArray(parsed.agents)
      ? parsed.agents.filter(isInstalledAgent)
      : [];
  } catch (e) {
    warn("Failed to parse registry-runners.json:", e);

    return [];
  }
}

function isInstalledAgent(raw: unknown): raw is InstalledRegistryAgent {
  const a = raw as Partial<InstalledRegistryAgent> | null;

  return (
    typeof a?.registryId === "string" &&
    typeof a.name === "string" &&
    typeof a.version === "string" &&
    typeof a.command === "string" &&
    Array.isArray(a.args) &&
    (a.distribution === "npx" ||
      a.distribution === "uvx" ||
      a.distribution === "binary")
  );
}

function write(agents: InstalledRegistryAgent[]): void {
  fs.mkdirSync(argusHomeDir(), { recursive: true });
  fs.writeFileSync(
    filePath(),
    `${JSON.stringify({ version: 1, agents }, null, 2)}\n`,
    { mode: 0o600 },
  );
}

export function saveInstalledAgent(agent: InstalledRegistryAgent): void {
  const others = listInstalledAgents().filter(
    (a) => a.registryId !== agent.registryId,
  );
  write([...others, agent]);
}

export function deleteInstalledAgent(registryId: string): void {
  write(listInstalledAgents().filter((a) => a.registryId !== registryId));
}
