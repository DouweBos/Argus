/**
 * Moving a running chat to another runner from the model picker. A switch
 * asked for mid-reply waits for it to finish; the composer says so until the
 * agent's status shows the new runner.
 */

import { create } from "zustand";
import type { RemoteAgentStatus } from "../lib/protocol";
import { request } from "../lib/request";
import { currentTransport } from "./connection";

export interface PendingSwitch {
  runnerId: string;
  runnerName: string;
}

interface RunnerSwitchState {
  pendingByAgent: Record<string, PendingSwitch>;
  /** Null `model` is the runner's default. Resolves whether it waits on the reply in progress. */
  switchRunner: (
    agentId: string,
    runner: { id: string; display_name: string },
    model: string | null,
  ) => Promise<boolean>;
  clearPending: (agentId: string) => void;
}

function connected() {
  const t = currentTransport();
  if (!t) {
    throw new Error("not connected");
  }

  return t;
}

export const useRunnerSwitchStore = create<RunnerSwitchState>()((set) => ({
  pendingByAgent: {},

  switchRunner: async (agentId, runner, model) => {
    const { deferred } = await request(connected(), "agents.switch_runner", {
      agent_id: agentId,
      runner_id: runner.id,
      model,
    });
    set((s) => {
      const pendingByAgent = { ...s.pendingByAgent };
      if (deferred) {
        pendingByAgent[agentId] = {
          runnerId: runner.id,
          runnerName: runner.display_name,
        };
      } else {
        delete pendingByAgent[agentId];
      }

      return { pendingByAgent };
    });

    return deferred;
  },

  clearPending: (agentId) =>
    set((s) => {
      if (!(agentId in s.pendingByAgent)) {
        return {};
      }
      const pendingByAgent = { ...s.pendingByAgent };
      delete pendingByAgent[agentId];

      return { pendingByAgent };
    }),
}));

/** "Switches to Codex when this reply finishes", while the switch still waits. */
export function pendingSwitchHint(
  pending: PendingSwitch | undefined,
  status: RemoteAgentStatus | undefined,
): string | null {
  if (!pending || status?.runner_id === pending.runnerId) {
    return null;
  }

  return `Switches to ${pending.runnerName} when this reply finishes`;
}

export function resetRunnerSwitch(): void {
  useRunnerSwitchStore.setState({ pendingByAgent: {} });
}
