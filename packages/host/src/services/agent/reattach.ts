/**
 * On boot, take back the agents the daemon kept running while no host was up:
 * rebuild each one from what the daemon recorded, seed its conversation from
 * the last save and replay its output since, so clients see it mid-turn.
 */

import {
  type AgentRecord,
  attachDurable,
  connectAgentd,
  forgetDurable,
  listDurableAgents,
  signalDurable,
} from "@argus/agent-runner";
import { stageConversation } from "@argus/conversation/live";
import { fromSavedMessages } from "@argus/conversation/reducer";
import type { ConversationMessage } from "@argus/conversation/types";
import { createLogger } from "@argus/host/logger";
import { appState } from "../../state";
import {
  ASSISTANT_SESSION_ID,
  restoreAssistantSession,
} from "../assistant/session";
import { getRunnerById } from "../llm/registry";
import { listSessions } from "../session/manager";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import { reattachAgentSession } from "./agentService";
import { loadHistoryIndex, loadStoredConversation } from "./chatHistory";
import { type DurableAgentMeta, parseDurableMeta } from "./durable";

const log = createLogger("agent:reattach");

export interface ReattachSummary {
  reattached: number;
  /** Exited while no host was up, or lost with a daemon that died. */
  dead: number;
  /** Running, but nothing here can take it back; stopped. */
  stopped: number;
}

let done: Promise<ReattachSummary> | null = null;

/** Settles once boot has taken back what it could; resumes wait on it so they don't double up. */
export function agentsReattached(): Promise<ReattachSummary> {
  return done ?? Promise.resolve({ reattached: 0, dead: 0, stopped: 0 });
}

export function startAgentReattach(): Promise<ReattachSummary> {
  done ??= connectAgentd()
    .then((client) => (client ? reattachAgents() : emptySummary()))
    .catch((e: unknown) => {
      log.error("reattaching agents failed:", e);

      return emptySummary();
    });

  return done;
}

function emptySummary(): ReattachSummary {
  return { reattached: 0, dead: 0, stopped: 0 };
}

export async function reattachAgents(): Promise<ReattachSummary> {
  const summary = emptySummary();
  const records = await listDurableAgents();
  for (const record of records) {
    summary[await reattachOne(record)] += 1;
  }
  if (records.length > 0) {
    telemetryCapture("agents_reattached", {
      reattached_bucket: countBucket(summary.reattached),
      dead_bucket: countBucket(summary.dead + summary.stopped),
    });
    log.info(
      `reattached ${summary.reattached} agent(s); ${summary.dead} found dead, ${summary.stopped} stopped`,
    );
  }

  return summary;
}

async function reattachOne(
  record: AgentRecord,
): Promise<keyof ReattachSummary> {
  const meta = parseDurableMeta(record.meta);
  const alive = !record.exit && pidAlive(record.pid);
  // A finished agent with output we haven't read still gets it folded in.
  const worthTaking =
    meta?.initialize &&
    (alive || record.exit) &&
    !appState.agents.has(record.agentId);
  const session = worthTaking ? await findSession(meta) : null;
  const runner = meta ? getRunnerById(meta.runnerId) : null;
  if (!meta || !worthTaking || !session || !runner?.attach) {
    return letGo(record, alive);
  }
  try {
    const from = stageSavedConversation(record.agentId, meta);
    if (from === null) {
      log.info(
        `[agent:${record.agentId}] saved chat outlived this run; not replaying it`,
      );

      return letGo(record, alive);
    }
    const { child, attached } = await attachDurable(record, from);
    await reattachAgentSession({ agentId: record.agentId, meta, child });
    // What went out while nobody could answer it gets its answer now.
    for (const pending of attached.pending) {
      child.injectLine(pending.line);
    }
  } catch (e) {
    log.warn(`[agent:${record.agentId}] couldn't reattach: ${String(e)}`);

    return letGo(record, alive);
  }

  return alive ? "reattached" : "dead";
}

/** Stop what can't come back; drop the record once it has exited. */
function letGo(record: AgentRecord, alive: boolean): keyof ReattachSummary {
  if (alive) {
    signalDurable(record.agentId, "SIGTERM");

    return "stopped";
  }
  forgetDurable(record.agentId);

  return "dead";
}

async function findSession(meta: DurableAgentMeta) {
  if (meta.sessionId === ASSISTANT_SESSION_ID) {
    return restoreAssistantSession(meta.repoRoot);
  }
  if (!appState.sessions.has(meta.sessionId)) {
    try {
      await listSessions(meta.repoRoot);
    } catch (e) {
      log.warn(`couldn't list sessions to reattach into: ${String(e)}`);
    }
  }

  return appState.sessions.get(meta.sessionId) ?? null;
}

/**
 * Seed the conversation from its last save and return the stdout offset that
 * save covers; with no save, everything is replayed into an empty chat. Null
 * when the save didn't come from this log, so replaying it would replace the
 * chat with a stale, prompt-less copy.
 */
export function stageSavedConversation(
  agentId: string,
  meta: Partial<Pick<DurableAgentMeta, "resumeRef">> &
    Pick<DurableAgentMeta, "repoRoot">,
): number | null {
  const index = loadHistoryIndex(meta.repoRoot);
  const entry = index.find((e) => e.agentId === agentId);
  // A later agent resumed the same chat and saves it now; saves upsert by
  // runner session, so this log replayed into an empty chat would overwrite it.
  if (
    !entry &&
    meta.resumeRef &&
    index.some((e) => e.sessionId === meta.resumeRef)
  ) {
    return null;
  }
  const saved = entry ? loadStoredConversation(meta.repoRoot, entry.id) : null;
  if (!saved || saved.messages.length === 0) {
    return 0;
  }
  if (saved.agentdOffset === undefined) {
    return null;
  }
  stageConversation(agentId, {
    ...fromSavedMessages(saved.messages as ConversationMessage[], {
      model: saved.model,
      sessionId: saved.sessionId,
      title: saved.title,
      keepPrompts: true,
    }),
    totalCost: saved.totalCost,
    totalDuration: saved.totalDuration,
  });

  return saved.agentdOffset;
}

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);

    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

export function countBucket(n: number): "0" | "1" | "2-5" | "6+" {
  if (n <= 1) {
    return n <= 0 ? "0" : "1";
  }

  return n <= 5 ? "2-5" : "6+";
}
