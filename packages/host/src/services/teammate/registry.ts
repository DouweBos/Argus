/**
 * The persisted teammates, and nothing else. A leaf, so the automation
 * policy can read a duty's teammate without importing the manager.
 */

import type { Teammate, TeammateProjectAutonomy } from "./models";
import type { AutonomyLevel } from "../automation/models";
import { isAutonomyLevel, normalizeGuardrails } from "../automation/guardrails";
import { readEnvelope, writeJson } from "../automation/jsonFile";
import { teammatesFilePath } from "./paths";

const SCHEMA_VERSION = 1;

let cache: Teammate[] | null = null;

export function teammateCache(): Teammate[] {
  if (!cache) {
    cache = readEnvelope<Teammate>(
      teammatesFilePath(),
      "teammates.json",
      "teammates",
      SCHEMA_VERSION,
    );
    for (const teammate of cache) {
      teammate.guardrails = normalizeGuardrails(teammate.guardrails);
      teammate.project_autonomy = normalizeProjectAutonomy(
        teammate.project_autonomy,
      );
    }
  }

  return cache;
}

export function persistTeammates(): void {
  writeJson(teammatesFilePath(), {
    version: SCHEMA_VERSION,
    teammates: teammateCache(),
  });
}

/** Test seam: the next read comes off disk again. */
export function resetTeammateCache(): void {
  cache = null;
}

export function findTeammate(id: string | null | undefined): Teammate | null {
  if (!id) {
    return null;
  }

  return teammateCache().find((t) => t.id === id) ?? null;
}

/** Valid entries only, one per project; a later entry for the same repo wins. */
export function normalizeProjectAutonomy(
  raw: unknown,
): TeammateProjectAutonomy[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const byRepo = new Map<string, AutonomyLevel>();
  for (const entry of raw as Partial<TeammateProjectAutonomy>[]) {
    if (
      typeof entry?.repo_root === "string" &&
      entry.repo_root &&
      isAutonomyLevel(entry.autonomy)
    ) {
      byRepo.set(entry.repo_root, entry.autonomy);
    }
  }

  return [...byRepo].map(([repo_root, autonomy]) => ({ repo_root, autonomy }));
}

/** The teammate's level in `repoRoot`: its override there, else its default. */
export function teammateAutonomyIn(
  teammate: Teammate,
  repoRoot: string | null,
): AutonomyLevel | null {
  const override = repoRoot
    ? teammate.project_autonomy?.find((p) => p.repo_root === repoRoot)
    : undefined;

  return override?.autonomy ?? teammate.autonomy;
}
