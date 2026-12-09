/**
 * Who a teammate conversation's turn is for. A turn the owner asked for runs
 * without the teammate's autonomy ceiling, in the owner's default permission
 * mode; anyone else, a duty report or another agent puts both back.
 */

import { warn } from "@argus/host/logger";
import { appState } from "../../state";
import { loadAppSettings } from "../appSettings/store";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import {
  ownerTurnOf,
  setOwnerTurn,
  teammateThreadForSession,
} from "./threadSessions";

/** Told to the teammate when its owner takes the conversation over. */
export const OWNER_TURN_NOTE =
  "(From Argus: this message is from the owner of this Argus. Your autonomy level doesn't limit what they ask: do it yourself, including starting, messaging or steering agents and sessions, instead of proposing it.)";

/** Records who the turn is for. True when the owner just took over, so the teammate should hear it. */
export async function noteTurnAuthor(
  agentId: string,
  fromOwner: boolean,
): Promise<boolean> {
  const agent = appState.agents.get(agentId);
  const sessionId = agent?.sessionId;
  if (!agent || !sessionId || !teammateThreadForSession(sessionId)) {
    return false;
  }
  const current = ownerTurnOf(sessionId);
  if (Boolean(current) === fromOwner) {
    return false;
  }
  if (fromOwner) {
    const previous = agent.permissionMode ?? null;
    const target = loadAppSettings().default_permission_mode ?? "ask";
    const switching = previous !== target;
    setOwnerTurn(sessionId, {
      restoreMode: switching ? (previous ?? "default") : null,
    });
    telemetryCapture("teammate_owner_turn", {
      left_plan_mode: previous === "plan",
    });
    if (switching) {
      await switchMode(agentId, target);
    }

    return true;
  }
  setOwnerTurn(sessionId, null);
  if (current?.restoreMode) {
    await switchMode(agentId, current.restoreMode);
  }

  return false;
}

async function switchMode(agentId: string, mode: string): Promise<void> {
  // Lazy: the agent service reaches back into the teammate service.
  const { setAgentPermissionMode } = await import("../agent/agentService");
  await setAgentPermissionMode(agentId, mode).catch((e: unknown) =>
    warn(`[teammate] couldn't switch ${agentId}'s mode: ${String(e)}`),
  );
}
