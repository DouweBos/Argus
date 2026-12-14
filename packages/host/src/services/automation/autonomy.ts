/**
 * Resolving the gate's inputs from live state: how far this automation may go
 * in this repo, and how many sessions it already has running.
 *
 * Effective autonomy is `min(app default, the teammate's level in this repo,
 * automation.autonomy, project ceiling)`, ignoring whichever of those is unset. A repo can always cap
 * itself lower than the app; never higher. Nothing set anywhere falls back to
 * `propose`.
 */

import type { Automation, AutomationGuardrails, AutonomyLevel } from "./models";
import { appState } from "../../state";
import { loadAppSettings } from "../appSettings/store";
import { loadArgusConfig } from "../session/argusConfig";
import { isOnMissingVolume } from "../session/volumeAvailability";
import { findTeammate, teammateAutonomyIn } from "../teammate/registry";
import { effectiveGuardrails } from "./effectiveSettings";
import { isAutonomyLevel, minAutonomy } from "./guardrails";
import { liveOwnedSessions } from "./ownedSessions";
import { listProposals } from "./proposals/manager";

/** App-wide cap on automation sessions running at once. */
export const DEFAULT_MAX_CONCURRENT_AUTOMATION_SESSIONS = 3;

export interface AutomationPolicy {
  autonomy: AutonomyLevel;
  guardrails: AutomationGuardrails;
  maxTotalSessions: number;
  /** The repo turned this automation off entirely. */
  disabledByProject: boolean;
}

/**
 * The app-level default, or null when unset. Null is "no opinion", not
 * `"propose"` — an absent cap must not cap what the automation itself asked
 * for.
 */
export function appDefaultAutonomy(): AutonomyLevel | null {
  const configured = loadAppSettings().default_autonomy;

  return isAutonomyLevel(configured) ? configured : null;
}

export function maxConcurrentAutomationSessions(): number {
  const configured = loadAppSettings().max_concurrent_automation_sessions;

  return typeof configured === "number" && configured > 0
    ? Math.floor(configured)
    : DEFAULT_MAX_CONCURRENT_AUTOMATION_SESSIONS;
}

/** The repo's `automations` block, or null when it has none / is unreadable. */
function projectAutomationConfig(repoRoot: string | null) {
  if (!repoRoot) {
    return null;
  }
  try {
    return loadArgusConfig(repoRoot).automations ?? null;
  } catch {
    // An unreadable project config must not raise the ceiling.
    return null;
  }
}

/**
 * What this automation is allowed to do in this repo. `repoRoot` is null when
 * the decision is not repo-bound yet, in which case only the app default and
 * the automation's own setting apply.
 */
export function resolvePolicy(
  automation: Automation,
  repoRoot: string | null,
): AutomationPolicy {
  const project = projectAutomationConfig(repoRoot);
  const guardrails = effectiveGuardrails(automation);

  // A project on a disconnected drive reads as "no config", which would drop
  // whatever ceiling and denylist it declares. We cannot know what it asked
  // for, so assume the most cautious answer rather than the most permissive.
  if (repoRoot && isOnMissingVolume(repoRoot)) {
    return {
      autonomy: "propose",
      guardrails,
      maxTotalSessions: maxConcurrentAutomationSessions(),
      disabledByProject: false,
    };
  }

  // Project denylists are additive: a repo can forbid more paths, never fewer.
  const projectDenylist = project?.path_denylist ?? [];
  if (projectDenylist.length > 0) {
    guardrails.path_denylist = [
      ...new Set([...guardrails.path_denylist, ...projectDenylist]),
    ];
  }

  // A duty answers to its teammate too: its ceiling, and its handle in a
  // repo's disabled list.
  const teammate = findTeammate(automation.teammate_id);
  const disabledByProject = (project?.disabled ?? []).some(
    (id) =>
      id === automation.id ||
      id === automation.template_id ||
      (teammate !== null && id === teammate.handle),
  );

  const autonomy = disabledByProject
    ? "propose"
    : minAutonomy(
        appDefaultAutonomy(),
        teammate ? teammateAutonomyIn(teammate, repoRoot) : null,
        automation.autonomy,
        project?.autonomy_ceiling,
      );

  return {
    autonomy,
    guardrails,
    maxTotalSessions: maxConcurrentAutomationSessions(),
    disabledByProject,
  };
}

/**
 * The run's own level: the lowest across every project in scope. It governs
 * only the host session's own shell and edits, which can reach any of those
 * repos; every tool that names a repo is decided by `resolvePolicy` for it.
 */
export function resolveHostAutonomy(automation: Automation): AutonomyLevel {
  const repoRoots = automation.scope.repo_roots;
  if (repoRoots.length === 0) {
    return resolvePolicy(automation, null).autonomy;
  }

  return minAutonomy(
    ...repoRoots.map(
      (repoRoot) => resolvePolicy(automation, repoRoot).autonomy,
    ),
  );
}

/**
 * Prompt lines for the projects whose level differs from the caller's overall
 * one; empty when every project is the same.
 */
export function perProjectAutonomyLines(
  automation: Automation,
  hostLevel: AutonomyLevel,
): string[] {
  const higher = automation.scope.repo_roots
    .map((repoRoot) => ({
      repoRoot,
      level: resolvePolicy(automation, repoRoot).autonomy,
    }))
    .filter(({ level }) => level !== hostLevel);
  if (higher.length === 0) {
    return [];
  }

  return [
    "",
    "Some projects have a level of their own:",
    "",
    ...higher.map(({ repoRoot, level }) => `- \`${repoRoot}\`: **${level}**`),
    "",
    "Every tool that acts on a project — `create_session`, `spawn_agent`, `open_session_pr`, `merge_session`, `review_pull_request`, `merge_pull_request` — is held to that project's level, so use them there. Only your own shell and file edits stay at your overall level.",
  ];
}

/**
 * What "in flight" means: a session the automation started that still exists.
 *
 * The agent going idle is not the end of the work — the branch is still open,
 * unreviewed and unmerged, and counting it as finished would let an automation
 * stack up branches forever without ever reaching `max_concurrent_sessions`.
 * The slot frees when the session is deleted, which is what merging or
 * abandoning it does.
 */
export interface ActiveSessionCounts {
  forAutomation: number;
  total: number;
}

export function countActiveAutomationSessions(
  automationId: string,
): ActiveSessionCounts {
  // A cross-project session's linked repos share its primary's slot.
  const live = liveOwnedSessions().filter(
    (s) => !appState.sessions.get(s.session_id)?.cross_project_of,
  );
  let forAutomation = live.filter(
    (s) => s.automation_id === automationId,
  ).length;
  let total = live.length;

  // A proposal that cleared the gate but whose session is still being created
  // holds its slot too, or two proposals emitted back to back both take it.
  for (const proposal of listProposals({ status: "auto_started" })) {
    if (proposal.session_id !== null) {
      continue;
    }
    total += 1;
    if (proposal.automation_id === automationId) {
      forAutomation += 1;
    }
  }

  return { forAutomation, total };
}
