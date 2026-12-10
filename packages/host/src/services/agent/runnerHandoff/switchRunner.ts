/**
 * Switch a chat to another runner without leaving it: the agent keeps its id,
 * tab, transcript and approval mode, its process is replaced by one on the
 * new runner, and that one reads the chat so far ahead of its next message.
 * A reply in progress finishes first; messages sent meanwhile queue behind
 * the switch. "Continue on…" is the variant that opens a new chat instead.
 */

import type { AgentSession } from "../models";
import type { LlmRunner } from "@argus/agent-runner";
import { dismissLimitResume, endLimitStall } from "@argus/claude-accounts";
import { warn } from "@argus/host/logger";
import { appState } from "../../../state";
import { getRunnerById, runnerAvailability } from "../../llm/registry";
import { broadcastNotification } from "../../notifications/notify";
import { capture as telemetryCapture } from "../../telemetry/telemetry";
import { respawnAgent, setAgentModel, telemetryRunner } from "../agentService";
import { isAgentBusy } from "../busy";
import {
  conversationOf,
  isInflight,
  recordRunnerSwitch,
} from "../conversation/folded";
import { transitionOf } from "../lifecycleState";
import { announceQueue } from "../messageQueue";
import { hasHistory } from "../resumeRef";
import { buildHandoffSeed } from "./seed";
import {
  clearPendingRunnerSwitch,
  pendingRunnerSwitch,
  setPendingRunnerSwitch,
} from "./switchPending";

/** Modes every runner maps; anything else falls back to the new runner's default. */
const CANONICAL_MODES = new Set(["ask", "auto", "plan", "review", "trusted"]);

export interface SwitchResult {
  /** The switch waits for the reply in progress to finish. */
  deferred: boolean;
}

function requireAgent(agentId: string): AgentSession {
  const agent = appState.agents.get(agentId);
  if (!agent) {
    throw `No agent found: ${agentId}`;
  }

  return agent;
}

function requireRunner(runnerId: string): LlmRunner {
  const runner = getRunnerById(runnerId);
  if (!runner) {
    throw `Unknown runner: ${runnerId}`;
  }

  return runner;
}

async function requireInstalled(runner: LlmRunner): Promise<void> {
  const availability = (await runnerAvailability()).get(runner.id);
  if (availability && !availability.available) {
    throw (
      availability.unavailableReason ?? `${runner.displayName} isn't installed`
    );
  }
}

function busy(agent: AgentSession): boolean {
  return isAgentBusy(agent) || isInflight(agent.agentId);
}

/**
 * Move the chat to `runnerId`, on `model` (null: that runner's default). On
 * the runner it's already on, this only changes the model.
 */
export async function switchAgentRunner(
  agentId: string,
  runnerId: string,
  model: string | null,
): Promise<SwitchResult> {
  const agent = requireAgent(agentId);
  const runner = requireRunner(runnerId);
  if (runner.id === agent.runner.id && !pendingRunnerSwitch(agentId)) {
    if (model && model !== agent.model) {
      await setAgentModel(agentId, model);
    }

    return { deferred: false };
  }
  await requireInstalled(runner);

  if (busy(agent)) {
    if (setPendingRunnerSwitch(agentId, { runnerId, model })) {
      agent.turnWaiters.push(() => {
        runPendingSwitch(agentId).catch(() => undefined);
      });
    }

    return { deferred: true };
  }
  // Held from here: a send while the process is replaced queues behind the switch.
  setPendingRunnerSwitch(agentId, { runnerId, model });
  await performSwitch(agentId, runner, model, false);

  return { deferred: false };
}

/** The turn ended; the latest pick goes ahead unless the agent went away. */
async function runPendingSwitch(agentId: string): Promise<void> {
  const next = pendingRunnerSwitch(agentId);
  const agent = appState.agents.get(agentId);
  const runner = next ? getRunnerById(next.runnerId) : undefined;
  if (!next || !agent || !runner) {
    clearPendingRunnerSwitch(agentId);
    announceQueue(agentId);

    return;
  }
  if (runner.id === agent.runner.id) {
    clearPendingRunnerSwitch(agentId);
    announceQueue(agentId);

    return;
  }
  try {
    await performSwitch(agentId, runner, next.model, true);
  } catch (e) {
    warn(`[agent:${agentId}] runner switch failed: ${String(e)}`);
    broadcastNotification({
      level: "error",
      message: `Couldn't switch the chat to ${runner.displayName}: ${String(e)}`,
      source: "agent",
    });
  }
}

/** The switch, then the queue it held back drains, whether it worked or not. */
async function performSwitch(
  agentId: string,
  runner: LlmRunner,
  model: string | null,
  deferred: boolean,
): Promise<void> {
  try {
    await switchInPlace(agentId, runner, model, deferred);
  } finally {
    clearPendingRunnerSwitch(agentId);
    announceQueue(agentId);
  }
}

async function switchInPlace(
  agentId: string,
  runner: LlmRunner,
  model: string | null,
  deferred: boolean,
): Promise<void> {
  // A wake or rewind under way replaces the slot this is about to change.
  await transitionOf(agentId)?.settled;
  const agent = requireAgent(agentId);
  const from = agent.runner;
  const before = { model: agent.model, effort: agent.effort ?? null };
  const conversation = conversationOf(agentId);
  const seeded = hasHistory(agent) || conversation.messages.length > 0;
  const capture = (success: boolean): void =>
    telemetryCapture("agent_runner_switched", {
      from_runner: telemetryRunner(from),
      to_runner: telemetryRunner(runner),
      deferred,
      seeded,
      success,
    });

  agent.runner = runner;
  // Model ids and effort levels don't carry across runners.
  agent.model = model ?? runner.defaultModel?.() ?? null;
  agent.resolvedModel = null;
  agent.effort = null;
  if (agent.permissionMode && !CANONICAL_MODES.has(agent.permissionMode)) {
    agent.permissionMode = null;
  }
  try {
    await respawnAgent(agentId, { keepModel: true });
  } catch (e) {
    capture(false);
    throw e;
  }

  // The chat goes on in this agent; a continue scheduled for the old runner would race it.
  dismissLimitResume(agentId);
  endLimitStall(agentId);

  const fresh = appState.agents.get(agentId);
  if (fresh && seeded) {
    const mcp =
      runner.capabilities().supportsMcp &&
      fresh.handle?.reachesHttpMcp?.() !== false;
    fresh.pendingSeed = buildHandoffSeed({
      conversation,
      fromAgentId: agentId,
      fromRunner: from.displayName,
      mcp,
    }).text;
  }
  recordRunnerSwitch(
    agentId,
    runner.id,
    seeded
      ? {
          runner: { from: from.displayName, to: runner.displayName },
          model: { from: before.model, to: fresh?.model ?? null },
          ...(before.effort
            ? { effort: { from: before.effort, to: null } }
            : {}),
        }
      : null,
  );
  capture(true);
}
