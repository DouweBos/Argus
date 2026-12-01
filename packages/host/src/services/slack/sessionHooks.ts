/**
 * The host services behind the Slack cards: a teammate's proposals (the same
 * accept the inbox uses) and what deleting a finished session would lose.
 */

import type { SessionDeletion } from "./blocks";
import type { SlackProposalDeps } from "./deps";
import type { Proposal } from "../automation/proposals/models";
import path from "node:path";
import { appState } from "../../state";
import {
  dismissProposal,
  getProposal,
  updateProposal,
} from "../automation/proposals/manager";
import {
  getSessionCommitsAhead,
  getSessionStatus,
} from "../session/sessionOps";

function startable(p: Proposal): boolean {
  const asksForSession =
    p.cta?.kind === "start_session" ||
    (p.cta === null && p.recommended_action === "start_session");

  return (
    asksForSession && p.status === "pending" && !p.start_stage && !p.session_id
  );
}

export const slackProposals: SlackProposalDeps = {
  get: (id) => {
    const p = getProposal(id);

    return p
      ? {
          id: p.id,
          runId: p.run_id,
          title: p.title,
          summary: p.summary,
          repoRoot: p.repo_root,
          startable: startable(p),
        }
      : null;
  },
  setProject: (id, repoRoot) => {
    updateProposal(id, { repo_root: repoRoot });
  },
  accept: async (id) => {
    // Lazy: accepting reaches into the agent stack.
    const { acceptProposal } = await import("../automation/proposals/accept");
    const started = await acceptProposal(id);

    return { sessionId: started.session_id, agentId: started.agent_id };
  },
  dismiss: (id) => {
    dismissProposal(id, "Dismissed from Slack");
  },
};

/**
 * Only a worktree session may go from Slack; never the project's own
 * checkout, a scratch pad or an automation's host.
 */
export async function sessionDeletion(
  sessionId: string,
): Promise<SessionDeletion | null> {
  const session = appState.sessions.get(sessionId);
  if (
    !session ||
    session.kind !== "worktree" ||
    path.resolve(session.path) === path.resolve(session.repo_root)
  ) {
    return null;
  }
  const status = await getSessionStatus(sessionId).catch(() => "");

  return {
    sessionId,
    uncommitted: status.split("\n").filter((l) => l.trim()).length,
    unmerged: await getSessionCommitsAhead(sessionId).catch(() => 0),
  };
}
