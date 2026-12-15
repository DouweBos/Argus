/**
 * Which automation a session answers to. One lookup for the shell guard and
 * the MCP guards, so an agent inside a session an automation started is held
 * to the same ladder whichever door it uses.
 */

import type { Automation, AutonomyLevel } from "./models";
import { appState } from "../../state";
import { chatAutomationFor, threadRunId } from "../teammate/chatPolicy";
import {
  isOwnerTurn,
  teammateThreadForSession,
} from "../teammate/threadSessions";
import { resolveHostAutonomy, resolvePolicy } from "./autonomy";
import { getAutomation, listAutomationRuns } from "./manager";
import { automationOwningSession, isSessionAdopted } from "./ownedSessions";
import { listProposals } from "./proposals/manager";

/** The automation a session belongs to, and how far that session may go. */
export interface SessionAutonomy {
  automation: Automation;
  autonomy: AutonomyLevel;
  /**
   * `host` is a run's own session and `thread` a teammate conversation: both
   * span every repo in scope and have no branch of their own. `owned` is a
   * worktree the automation started, bound to one repo and one branch.
   */
  kind: "host" | "owned" | "thread";
  /** The run (or conversation) that started it, for claiming sessions it creates. */
  runId: string | null;
}

/**
 * Which automation started this session, if any. A session a human accepted
 * from the inbox, or took over, is deliberately not here: the human is the
 * authority for it.
 */
export function automationSessionAutonomy(
  sessionId: string,
): SessionAutonomy | null {
  // A teammate's conversation answers to the teammate's own ceiling, except
  // on a turn its owner asked for.
  const thread = teammateThreadForSession(sessionId);
  if (thread) {
    if (isOwnerTurn(sessionId)) {
      return null;
    }
    const automation = chatAutomationFor(thread.teammateId);

    return automation
      ? {
          automation,
          autonomy: resolveHostAutonomy(automation),
          kind: "thread",
          runId: threadRunId(thread.threadId),
        }
      : null;
  }

  const hostRun = listAutomationRuns().find(
    (run) => run.host_session_id === sessionId,
  );
  if (hostRun) {
    const automation = getAutomation(hostRun.automation_id);
    if (automation) {
      return {
        automation,
        // Following's runs stay inside Argus: see `runner.ts`.
        autonomy: hostRun.followed
          ? "propose"
          : resolveHostAutonomy(automation),
        kind: "host",
        runId: hostRun.id,
      };
    }
  }

  if (isSessionAdopted(sessionId)) {
    return null;
  }

  const claim = automationOwningSession(sessionId);
  if (claim) {
    const automation = getAutomation(claim.automation_id);
    if (automation) {
      return owned(automation, sessionId, claim.run_id);
    }
  }

  for (const proposal of listProposals({ status: "auto_started" })) {
    if (proposal.session_id !== sessionId) {
      continue;
    }
    const automation = getAutomation(proposal.automation_id);
    if (automation) {
      return owned(automation, sessionId, proposal.run_id);
    }
  }

  return null;
}

/** The automation behind an agent, wherever it runs: host, conversation or owned session. */
export function automationForAgent(
  agentId: string | null,
): SessionAutonomy | null {
  const sessionId = agentId ? appState.agents.get(agentId)?.sessionId : null;

  return sessionId ? automationSessionAutonomy(sessionId) : null;
}

function owned(
  automation: Automation,
  sessionId: string,
  runId: string | null,
): SessionAutonomy {
  const repoRoot = appState.sessions.get(sessionId)?.repo_root ?? null;

  return {
    automation,
    autonomy: resolvePolicy(automation, repoRoot).autonomy,
    kind: "owned",
    runId,
  };
}
