/**
 * Autonomy checks applied to the *ordinary* MCP tools when the caller is an
 * automation: its run's host agent, a teammate conversation, or an agent in a
 * session the automation started. Each decision uses the repo it acts on.
 *
 * `emit_proposal` is not the only way a run could start work — `create_session`
 * plus `spawn_agent` would do it, and `merge_session` would finish it. Those
 * tools stay on the list (a `draft`-level run legitimately needs them), so the
 * ladder is enforced here instead. A playbook cannot argue past this: it is a
 * refusal returned from the tool call itself.
 */

import type { Session } from "../session/models";
import { appState } from "../../state";
import { resolvePolicy } from "../automation/autonomy";
import { evaluateMerge, atLeastAutonomy } from "../automation/guardrails";
import { getAutomationRun } from "../automation/manager";
import {
  automationOwningSession,
  isSessionAdopted,
  recordAutomationSession,
} from "../automation/ownedSessions";
import { listProposals } from "../automation/proposals/manager";
import { automationForAgent } from "../automation/sessionOwner";
import { branchChecksClean } from "../codeHost/pullRequests";
import { automationRunForAgent } from "./automationCaller";

/**
 * The automation behind a caller, with its policy resolved for `repoRoot`. A
 * run Following fired stays at `propose` in every repo: it may not act outside Argus.
 */
export function callerPolicy(
  callerAgentId: string | null,
  repoRoot: string | null,
) {
  const owner = automationForAgent(callerAgentId);
  if (!owner) {
    return null;
  }
  const policy = resolvePolicy(owner.automation, repoRoot);
  const followed =
    owner.kind === "host" &&
    owner.runId !== null &&
    getAutomationRun(owner.runId)?.followed === true;

  return {
    automation: owner.automation,
    policy: followed ? { ...policy, autonomy: "propose" as const } : policy,
  };
}

/**
 * Refusal text when an automation host below `draft` tries to create a session
 * or spawn an agent. Null means "not an automation, or allowed".
 */
export function automationWorkBlock(
  callerAgentId: string | null,
  repoRoot: string | null,
): string | null {
  const resolved = callerPolicy(callerAgentId, repoRoot);
  if (!resolved) {
    return null;
  }
  if (resolved.policy.disabledByProject) {
    return "Refused: this project has the automation disabled. Emit a proposal instead.";
  }
  if (!atLeastAutonomy(resolved.policy.autonomy, "draft")) {
    return `Refused: this automation runs at autonomy "${resolved.policy.autonomy}", which cannot start work. Call emit_proposal instead — a human decides from the inbox.`;
  }

  return null;
}

/**
 * Refusal text when an automation merges a session: `auto_merge` in its repo,
 * and green CI when the guardrails require it — the same `evaluateMerge` that
 * `merge_pull_request` applies.
 */
export async function automationMergeBlock(
  callerAgentId: string | null,
  session: Session,
): Promise<string | null> {
  const resolved = callerPolicy(callerAgentId, session.repo_root);
  if (!resolved) {
    return null;
  }
  const { policy } = resolved;
  const needsCi =
    policy.guardrails.require_clean_ci &&
    atLeastAutonomy(policy.autonomy, "auto_merge");
  const ciClean = needsCi
    ? await branchChecksClean(session.repo_root, session.branch)
    : true;
  const decision = evaluateMerge({
    autonomy: policy.autonomy,
    guardrails: policy.guardrails,
    ciClean,
  });

  return decision.allowed ? null : `Refused: ${decision.reason}.`;
}

/** Session lookup by id for the automation-only tools. */
export function sessionById(id: string): Session | null {
  return appState.sessions.get(id) ?? null;
}

/**
 * Claim a session an automation just created — from its host, a conversation
 * or one of its own sessions — so it counts against its concurrency and the
 * guards hold whatever runs in it to the automation's ladder.
 */
export function recordAutomationSessionForCaller(
  callerAgentId: string | null,
  sessionId: string,
): void {
  const owner = automationForAgent(callerAgentId);
  if (!owner) {
    return;
  }
  recordAutomationSession(owner.automation.id, owner.runId, sessionId);
}

/** Whether `sessionId` is one this automation started. */
function ownsSession(automationId: string, sessionId: string): boolean {
  if (isSessionAdopted(sessionId)) {
    return false;
  }
  if (automationOwningSession(sessionId)?.automation_id === automationId) {
    return true;
  }

  return listProposals({ automationId, status: "auto_started" }).some(
    (p) => p.session_id === sessionId,
  );
}

/**
 * Refusal text when an automation host reaches into a session with one of the
 * tools that act on an existing one — `write_session_file`, `trigger_run`,
 * `stop_terminal`, `delete_session`. Two conditions, both of which `automationWorkBlock` alone
 * would miss: the ladder (a `propose` run may not act at all) and ownership (a
 * run may not edit, run or delete a session a human made).
 */
export function automationSessionToolBlock(
  callerAgentId: string | null,
  session: Session,
  action: string,
): string | null {
  const resolved = callerPolicy(callerAgentId, session.repo_root);
  if (!resolved) {
    return null;
  }
  const ladder = automationWorkBlock(callerAgentId, session.repo_root);
  if (ladder) {
    return ladder;
  }
  const run = automationRunForAgent(callerAgentId);
  const isOwnHost = run !== null && session.kind === "automation_host";
  if (isOwnHost || ownsSession(resolved.automation.id, session.id)) {
    return null;
  }

  return `Refused: ${action} targets session "${session.display_name || session.branch}", which this automation did not create. Automations may only act on their own sessions — emit a proposal if a human should touch this one.`;
}
