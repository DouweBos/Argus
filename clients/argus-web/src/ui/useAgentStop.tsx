/**
 * A stopped agent's tab: why it stopped, and Resume (same agent, in place) or
 * Start New Agent when its conversation never started.
 */

import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import {
  type AgentStopNotice,
  agentStopNotice,
  describeError,
  spawnableMode,
} from "@argus/client-core";
import { AgentStoppedCard } from "@argus/peacock";
import { openAgent } from "../routing/open";
import { useAgentsStore } from "../stores/agents";
import { useConnectionStore } from "../stores/connection";

/** Stops the user can do something about before resuming. */
const FIXABLE = new Set<AgentStopNotice["reason"]>([
  "auth",
  "disk_full",
  "usage_limit",
]);

export interface AgentStop {
  notice: AgentStopNotice | null;
  /** A send should resume the agent first. */
  resumable: boolean;
  /** Stopped for good here: the composer is disabled. */
  blocked: boolean;
  busy: boolean;
  card: ReactNode;
  /** Resolves false (and shows the host's reason) when it didn't resume. */
  resume: (via: "button" | "send") => Promise<boolean>;
}

export function useAgentStop(agentId: string): AgentStop {
  const status = useAgentsStore((s) => s.statusByAgent[agentId]);
  const resumeAgent = useAgentsStore((s) => s.resumeAgent);
  const spawnAgent = useAgentsStore((s) => s.spawnAgent);
  const stopAgentProcess = useAgentsStore((s) => s.stopAgentProcess);
  const hasControl = useConnectionStore((s) => s.hasControl());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const notice = useMemo(
    () => (status ? agentStopNotice(status) : null),
    [status],
  );
  const stopped = notice !== null;

  useEffect(() => {
    setError(null);
  }, [agentId, stopped]);

  const resume = useCallback(
    async (via: "button" | "send") => {
      setBusy(true);
      setError(null);
      try {
        await resumeAgent(agentId, via);

        return true;
      } catch (err) {
        setError(describeError(err));

        return false;
      } finally {
        setBusy(false);
      }
    },
    [agentId, resumeAgent],
  );

  const startNew = useCallback(async () => {
    if (!status) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const mode = spawnableMode(status.permission_mode);
      const agent = await spawnAgent(status.session_id, {
        ...(status.model ? { model: status.model } : {}),
        ...(mode ? { permissionMode: mode } : {}),
        ...(status.runner_id ? { runnerId: status.runner_id } : {}),
      });
      openAgent(agent);
      stopAgentProcess(agentId).catch(() => {});
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  }, [agentId, spawnAgent, status, stopAgentProcess]);

  const resumable = Boolean(notice?.canResume && hasControl);
  const card = notice && (
    <AgentStoppedCard
      busy={busy}
      detail={notice.detail}
      error={error}
      title={notice.title}
      tone={FIXABLE.has(notice.reason) ? "warning" : "error"}
      onResume={resumable ? () => void resume("button") : undefined}
      onStartNew={
        hasControl && !notice.canResume ? () => void startNew() : undefined
      }
    />
  );

  return {
    notice,
    resumable,
    blocked: stopped && !resumable,
    busy,
    card,
    resume,
  };
}
