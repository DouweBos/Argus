/**
 * What a stopped agent's tab says about why it went away and whether it can
 * pick up again. The strings are shared with the Apple and Android clients.
 */

import type {
  AgentStopReason,
  RemoteAgentStatus,
} from "@argus/remote-protocol";

export interface AgentStopNotice {
  /** The stop reason, null when the host didn't say. */
  reason: AgentStopReason | null;
  title: string;
  detail: string | null;
  /** Its conversation started, so `agents.resume` can bring it back. */
  canResume: boolean;
}

const REASON_COPY: Record<AgentStopReason, { title: string; detail: string }> =
  {
    disk_full: {
      title: "The disk is full",
      detail:
        "The agent stopped because this computer ran out of disk space. Free up some space, then resume.",
    },
    usage_limit: {
      title: "Usage limit reached",
      detail:
        "The agent stopped at its plan's usage limit. Resume once it resets.",
    },
    auth: {
      title: "Signed out of Claude",
      detail:
        "The agent stopped because its Claude account needs signing in again. Sign in from Settings, then resume.",
    },
    killed: {
      title: "The agent was killed",
      detail: "Its process was ended from outside Argus.",
    },
    crashed: {
      title: "The agent crashed",
      detail: "Its process exited with an error.",
    },
    exited: {
      title: "The agent exited",
      detail: "Its process ended on its own.",
    },
  };

export const CANNOT_RESUME_DETAIL =
  "It stopped before its conversation started, so it can't be resumed. Start a new agent in this session instead.";

export const DISK_FULL_CANNOT_RESUME_DETAIL =
  "This computer ran out of disk space before the agent's conversation started. Free up some space, then start a new agent in this session.";

/** Null while the agent is alive (running, idle, waiting on the user). */
export function agentStopNotice(
  agent: Pick<
    RemoteAgentStatus,
    "runner_session_id" | "status" | "stop_reason"
  >,
): AgentStopNotice | null {
  if (agent.status !== "stopped" && agent.status !== "error") {
    return null;
  }
  const reason = agent.stop_reason ?? null;
  const canResume = Boolean(agent.runner_session_id);
  const copy = reason ? REASON_COPY[reason] : null;
  const title =
    copy?.title ??
    (agent.status === "error"
      ? "The agent stopped with an error"
      : "The agent stopped");

  return {
    reason,
    title,
    detail: canResume
      ? (copy?.detail ?? null)
      : reason === "disk_full"
        ? DISK_FULL_CANNOT_RESUME_DETAIL
        : CANNOT_RESUME_DETAIL,
    canResume,
  };
}
