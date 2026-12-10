/**
 * The embedder's agents, as the account policies see them. The policies only
 * decide; spawning, sending and storing pins stay with the embedder.
 */

export interface AccountAgent {
  agentId: string;
  sessionId: string;
  /** The agent that spawned it, so a handoff can take stalled children along. */
  parentAgentId: string | null;
  /** Only `claude-code` agents have accounts; other runners get plan warnings. */
  runnerId: string;
  /** `idle` between turns; `stopped` and `error` once it's gone. */
  status: string;
  /** The Claude account baked into its subprocess at spawn; null before one. */
  accountId: string | null;
  /** Mid-turn, or waiting on a prompt or a permission answer. */
  busy: boolean;
}

/** The project's opt-ins for an agent stalled on a spent plan limit. */
export interface LimitPolicy {
  /** Send "continue" when the limit resets. */
  autoContinue: boolean;
  /** Move to the signed-in account with the most room and continue there. */
  autoSwitchAccount: boolean;
}

export interface AccountAgentHost {
  agent: (agentId: string) => AccountAgent | undefined;
  agents: () => Iterable<AccountAgent>;
  /** The session's pinned account: null when unpinned, undefined when there's no such session. */
  sessionAccount: (sessionId: string) => string | null | undefined;
  /** The default account of the session's project, if it sets one. */
  projectAccount?: (sessionId: string) => string | null;
  /**
   * Store the session's pin. `pin` is a new choice (drop anything pre-spawned
   * on the old account); `rollback` restores the pin a failed switch replaced.
   */
  setSessionAccount: (
    sessionId: string,
    accountId: string | null,
    reason: "pin" | "rollback",
  ) => void;
  limitPolicy: (agentId: string) => LimitPolicy;
  /** Call `done` once, with the agent's status, when its current turn ends; it must survive a respawn. */
  onTurnEnd: (agentId: string, done: (status: string) => void) => void;
  /** What `--resume` brings back. `hasHistory`: a respawn must not lose it. */
  conversation: (agentId: string) => {
    hasHistory: boolean;
    resumeRef: string | null;
  };
  /** Respawn the agent in place on its session's account, keeping its model. */
  respawn: (agentId: string, opts: { resumeRef?: string }) => Promise<void>;
  sendMessage: (agentId: string, message: string) => void;
}

export function isGone(agent: AccountAgent | undefined): boolean {
  return !agent || agent.status === "stopped" || agent.status === "error";
}
