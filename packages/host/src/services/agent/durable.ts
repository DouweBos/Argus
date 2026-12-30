/**
 * What the agent daemon keeps for each agent on the host's behalf: enough to
 * rebuild its `AgentSession` when a new host reattaches.
 */

import type { AgentProfile, AgentSession, AgentStatusValue } from "./models";
import type { RuntimePlatform } from "../session/models";
import {
  type InitializeResponse,
  isDurable,
  setDurableMeta,
} from "@argus/agent-runner";
import { appState } from "../../state";

export interface DurableAgentMeta {
  v: 1;
  runnerId: string;
  sessionId: string;
  repoRoot: string;
  parentAgentId: string | null;
  /** Survives a restart: the parent still hears when this agent stops. */
  notifyParent?: boolean;
  parentCallbackDone?: boolean;
  model: string | null;
  permissionMode: string | null;
  accountId: string | null;
  effort: string | null;
  profile?: AgentProfile;
  appendSystemPrompt?: string;
  platformsOverride?: RuntimePlatform[];
  allowRules?: string[];
  createdAt: number;
  spawnId: string | null;
  resumeRef: string | null;
  status: AgentStatusValue;
  turnsCompleted: number;
  costUsd: number;
  /** Null until the runner's handshake finished; such an agent isn't taken back. */
  initialize: InitializeResponse | null;
}

export function durableMetaOf(agent: AgentSession): DurableAgentMeta | null {
  const session = appState.sessions.get(agent.sessionId);
  if (!session) {
    return null;
  }

  return {
    v: 1,
    runnerId: agent.runner.id,
    sessionId: agent.sessionId,
    repoRoot: session.repo_root,
    parentAgentId: agent.parentAgentId,
    notifyParent: agent.notifyParent,
    parentCallbackDone: agent.parentCallbackDone,
    model: agent.model,
    permissionMode: agent.permissionMode ?? null,
    accountId: agent.accountId ?? null,
    effort: agent.effort ?? null,
    profile: agent.profile,
    appendSystemPrompt: agent.appendSystemPrompt,
    platformsOverride: agent.platformsOverride,
    allowRules: agent.allowRules,
    createdAt: agent.createdAt,
    spawnId: agent.spawnId ?? null,
    resumeRef: agent.resumeRef ?? null,
    status: agent.status,
    turnsCompleted: agent.turnsCompleted,
    costUsd: agent.costUsd,
    initialize: agent.handle.initializeResponse(),
  };
}

export function parseDurableMeta(meta: unknown): DurableAgentMeta | null {
  if (!meta || typeof meta !== "object") {
    return null;
  }
  const m = meta as Partial<DurableAgentMeta>;
  if (
    m.v !== 1 ||
    typeof m.runnerId !== "string" ||
    typeof m.sessionId !== "string" ||
    typeof m.repoRoot !== "string"
  ) {
    return null;
  }

  return m as DurableAgentMeta;
}

/** Tell the daemon what it takes to bring this agent back; a no-op for plain children. */
export function syncDurableMeta(agentId: string): void {
  const agent = appState.agents.get(agentId);
  if (!agent || agent.paused || !isDurable(agentId)) {
    return;
  }
  const meta = durableMetaOf(agent);
  if (meta) {
    setDurableMeta(agentId, meta);
  }
}
