/**
 * The host's agents as `@argus/claude-accounts` sees them. Respawning and
 * sending come in from the agent service, which imports this module.
 */

import type { AgentSession } from "./models";
import type { AccountAgent, AccountAgentHost } from "@argus/claude-accounts";
import { appState } from "../../state";
import { loadArgusConfig } from "../session/argusConfig";
import { setSessionClaudeAccount } from "../session/sessionOps";
import { isAgentBusy } from "./busy";
import { projectDefaultAccount } from "./projectAccount";
import { hasHistory, resumeRefOf } from "./resumeRef";
import { pinSessionAccount } from "./sessionAccountPin";

export interface AgentActions {
  respawn: (
    agentId: string,
    opts: { keepModel: boolean; resumeRef?: string },
  ) => Promise<unknown>;
  send: (agentId: string, message: string) => void;
}

function view(agent: AgentSession): AccountAgent {
  return {
    agentId: agent.agentId,
    sessionId: agent.sessionId,
    parentAgentId: agent.parentAgentId ?? null,
    runnerId: agent.runner.id,
    status: agent.status,
    accountId: agent.accountId ?? null,
    busy: isAgentBusy(agent),
  };
}

function limitPolicy(agentId: string) {
  const agent = appState.agents.get(agentId);
  const repoRoot = agent && appState.sessions.get(agent.sessionId)?.repo_root;
  if (!repoRoot) {
    return { autoContinue: false, autoSwitchAccount: false };
  }
  try {
    const config = loadArgusConfig(repoRoot);

    return {
      autoContinue: config.auto_continue_on_limit === true,
      autoSwitchAccount: config.auto_switch_account_on_limit === true,
    };
  } catch {
    return { autoContinue: false, autoSwitchAccount: false };
  }
}

export function hostAccountAgents(actions: AgentActions): AccountAgentHost {
  return {
    agent: (agentId) => {
      const agent = appState.agents.get(agentId);

      return agent ? view(agent) : undefined;
    },
    agents: () => [...appState.agents.values()].map(view),
    sessionAccount: (sessionId) => {
      const session = appState.sessions.get(sessionId);

      return session ? (session.claude_account_id ?? null) : undefined;
    },
    projectAccount: (sessionId) =>
      projectDefaultAccount(appState.sessions.get(sessionId)?.repo_root),
    setSessionAccount: (sessionId, accountId, reason) => {
      if (reason === "pin") {
        pinSessionAccount(sessionId, accountId);
      } else {
        setSessionClaudeAccount(sessionId, accountId);
      }
    },
    limitPolicy,
    onTurnEnd: (agentId, done) => {
      appState.agents.get(agentId)?.turnWaiters.push(done);
    },
    conversation: (agentId) => {
      const agent = appState.agents.get(agentId);

      return agent
        ? { hasHistory: hasHistory(agent), resumeRef: resumeRefOf(agent) }
        : { hasHistory: false, resumeRef: null };
    },
    respawn: async (agentId, { resumeRef }) => {
      await actions.respawn(agentId, { keepModel: true, resumeRef });
    },
    sendMessage: actions.send,
  };
}
