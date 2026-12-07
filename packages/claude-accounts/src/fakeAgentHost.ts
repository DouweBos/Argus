/**
 * An in-memory `AccountAgentHost` for tests, here and in embedders: agents and
 * session pins are plain maps, and every call the policies make is recorded.
 */

import type { AccountAgent, AccountAgentHost, LimitPolicy } from "./agentHost";
import { resolveAccountForSession } from "./accounts";

export interface FakeAgent extends AccountAgent {
  /** Callbacks waiting on the current turn; `endTurn` runs them. */
  turnEnds: ((status: string) => void)[];
  hasHistory: boolean;
  resumeRef: string | null;
}

export interface FakeAgentHost extends AccountAgentHost {
  agentMap: Map<string, FakeAgent>;
  /** Session id → pinned account (null when unpinned). */
  pins: Map<string, string | null>;
  policy: LimitPolicy;
  pinCalls: [string, string | null, "pin" | "rollback"][];
  respawns: [string, { resumeRef?: string }][];
  sent: [string, string][];
  /** Replace to make a respawn fail; by default the agent lands on its session's account. */
  onRespawn: (agent: FakeAgent) => Promise<void>;
  add: (agent: Partial<FakeAgent> & { agentId: string }) => FakeAgent;
  /** End the agent's turn with `status`, the way the host would. */
  endTurn: (agentId: string, status?: string) => void;
}

export function fakeAgentHost(): FakeAgentHost {
  const host: FakeAgentHost = {
    agentMap: new Map(),
    pins: new Map(),
    policy: { autoContinue: false, autoSwitchAccount: false },
    pinCalls: [],
    respawns: [],
    sent: [],
    onRespawn: async (agent) => {
      agent.accountId = resolveAccountForSession({
        claude_account_id: host.pins.get(agent.sessionId),
      });
    },
    add: (partial) => {
      const agent: FakeAgent = {
        sessionId: "s1",
        parentAgentId: null,
        runnerId: "claude-code",
        status: "idle",
        accountId: null,
        busy: false,
        turnEnds: [],
        hasHistory: false,
        resumeRef: null,
        ...partial,
      };
      host.agentMap.set(agent.agentId, agent);
      if (!host.pins.has(agent.sessionId)) {
        host.pins.set(agent.sessionId, null);
      }

      return agent;
    },
    endTurn: (agentId, status = "idle") => {
      const agent = host.agentMap.get(agentId);
      if (!agent) {
        return;
      }
      agent.busy = false;
      agent.status = status;
      const waiting = agent.turnEnds;
      agent.turnEnds = [];
      for (const done of waiting) {
        done(status);
      }
    },
    agent: (agentId) => host.agentMap.get(agentId),
    agents: () => host.agentMap.values(),
    sessionAccount: (sessionId) => host.pins.get(sessionId),
    setSessionAccount: (sessionId, accountId, reason) => {
      host.pinCalls.push([sessionId, accountId, reason]);
      host.pins.set(sessionId, accountId);
    },
    limitPolicy: () => host.policy,
    onTurnEnd: (agentId, done) => {
      host.agentMap.get(agentId)?.turnEnds.push(done);
    },
    conversation: (agentId) => {
      const agent = host.agentMap.get(agentId);

      return {
        hasHistory: agent?.hasHistory ?? false,
        resumeRef: agent?.resumeRef ?? null,
      };
    },
    respawn: async (agentId, opts) => {
      host.respawns.push([agentId, opts]);
      const agent = host.agentMap.get(agentId);
      if (agent) {
        await host.onRespawn(agent);
      }
    },
    sendMessage: (agentId, message) => {
      host.sent.push([agentId, message]);
    },
  };

  return host;
}
