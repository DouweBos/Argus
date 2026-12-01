/**
 * A person writing into an automation's session takes it over. The ladder caps
 * what an automation does unattended; once someone is in the chat they are the
 * authority, as they are for a proposal they accept from the inbox.
 */

import { appState } from "../../state";
import {
  adoptAutomationSession,
  automationOwningSession,
  isSessionAdopted,
} from "./ownedSessions";
import { listProposals } from "./proposals/manager";

/** Call from the composer paths only: messages agents and automations send
 * each other must not lift the cap. */
export function noteHumanMessage(agentId: string): void {
  const sessionId = appState.agents.get(agentId)?.sessionId;
  if (!sessionId || isSessionAdopted(sessionId)) {
    return;
  }

  const claim = automationOwningSession(sessionId);
  if (claim) {
    adoptAutomationSession(sessionId, {
      automationId: claim.automation_id,
      runId: claim.run_id,
    });

    return;
  }

  const proposal = listProposals({ status: "auto_started" }).find(
    (p) => p.session_id === sessionId,
  );
  if (proposal) {
    adoptAutomationSession(sessionId, {
      automationId: proposal.automation_id,
      runId: proposal.run_id,
    });
  }
}
