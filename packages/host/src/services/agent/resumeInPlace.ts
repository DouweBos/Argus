import { appState } from "../../state";
import { capture } from "../telemetry/telemetry";
import { respawnAgent } from "./lifecycle";
import { resumeRefOf } from "./resumeRef";
import { isDiskLow } from "./stopReason";

/**
 * Bring back an agent that stopped on its own on the same id, so its tab,
 * title, pin and transcript stay where they are.
 */
export async function resumeStoppedAgent(
  agentId: string,
  via: "button" | "send",
): Promise<void> {
  const agent = appState.agents.get(agentId);
  if (!agent) {
    throw `No agent found: ${agentId}`;
  }
  if (agent.status !== "stopped" && agent.status !== "error") {
    throw "The agent is already running.";
  }
  const resumeRef = resumeRefOf(agent);
  if (!resumeRef) {
    throw "This agent has no conversation to resume yet.";
  }
  const path = appState.sessions.get(agent.sessionId)?.path;
  if (path && (await isDiskLow(path))) {
    throw "The disk is still full. Free up some space, then resume.";
  }
  const stopReason = agent.stopReason ?? "unknown";
  await respawnAgent(agentId, { keepModel: true, resumeRef });
  capture("agent_resumed_inline", { via, stop_reason: stopReason });
}
