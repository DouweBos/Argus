/**
 * `ask_teammate`: a teammate, one of the person's session agents or the
 * Assistant handing a question or a piece of work to a teammate by its
 * handle, and getting the answer back as the tool result. A session agent or
 * the Assistant starts a new chain; see spec/composites/teammate-mentions.md.
 *
 * Bounded so teammates can't talk among themselves forever: a chain of
 * hand-offs is at most three deep, never comes back round to a teammate
 * already in it, and stops when the day's automation budget is spent. The
 * one asked works at its own autonomy, which is never raised by who asked.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { appState } from "../../state";
import { getAutomation, getAutomationRun } from "../automation/manager";
import { automationForAgent } from "../automation/sessionOwner";
import { dailyBudgetBlock } from "../automation/spend";
import { teammateCache } from "../teammate/registry";
import { teammatesActive } from "../teammate/settings";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import {
  automationRunForAgent,
  teammateThreadForAgent,
} from "./automationCaller";

export const MAX_HANDOFF_DEPTH = 3;
const HANDOFF_TIMEOUT_MS = 15 * 60_000;

/** Which teammates a hand-off thread already passed through, asker first. */
const chains = new Map<string, string[]>();
/** One standing conversation per asker thread and teammate asked. */
const handoffThreads = new Map<string, string>();

function text(body: string, isError = false) {
  return { content: [{ type: "text" as const, text: body }], isError };
}

type Asker = "assistant" | "session" | "teammate";

interface Caller {
  asker: Asker;
  /** The teammate the caller speaks for; null for a session agent or the Assistant. */
  teammateId: string | null;
  chain: string[];
  threadKey: string;
}

/**
 * Who is asking: a teammate (in a conversation or a duty run), one of the
 * person's session agents, or the Assistant. Null for an automation run that
 * belongs to no teammate, which has no one to ask on behalf of.
 */
export function callerOf(callerAgentId: string | null): Caller | null {
  const thread = teammateThreadForAgent(callerAgentId);
  if (thread) {
    return {
      asker: "teammate",
      teammateId: thread.teammateId,
      chain: chains.get(thread.threadId) ?? [thread.teammateId],
      threadKey: thread.threadId,
    };
  }
  const run = automationRunForAgent(callerAgentId);
  if (run) {
    const teammateId = getAutomation(run.automationId)?.teammate_id ?? null;

    return teammateId
      ? {
          asker: "teammate",
          teammateId,
          chain: [teammateId],
          threadKey: `run:${run.runId}`,
        }
      : null;
  }
  // A session a run started is the run's work: its teammate's, or no one's.
  const owned = automationForAgent(callerAgentId);
  if (owned) {
    const teammateId = owned.automation.teammate_id ?? null;

    return teammateId
      ? {
          asker: "teammate",
          teammateId,
          chain: [teammateId],
          threadKey: `run:${owned.runId ?? callerAgentId}`,
        }
      : null;
  }
  const agent = callerAgentId ? appState.agents.get(callerAgentId) : null;
  const kind = agent ? appState.sessions.get(agent.sessionId)?.kind : null;
  if (!callerAgentId || !kind || kind === "automation_host") {
    return null;
  }

  return {
    asker: kind === "assistant" ? "assistant" : "session",
    teammateId: null,
    chain: [],
    threadKey: `agent:${callerAgentId}`,
  };
}

function authorOf(caller: Caller): string {
  if (caller.asker === "assistant") {
    return "The Assistant";
  }
  const from = caller.teammateId
    ? teammateCache().find((t) => t.id === caller.teammateId)
    : null;
  if (from) {
    return `@${from.handle}`;
  }

  return caller.asker === "session" ? "Your session agent" : "A teammate";
}

/** Why a hand-off may not happen, or null when it may. */
export function handoffBlock(chain: string[], targetId: string): string | null {
  if (chain.includes(targetId)) {
    return "Refused: that teammate is already part of this conversation. Answer from what you have.";
  }
  if (chain.length >= MAX_HANDOFF_DEPTH) {
    return `Refused: hand-offs go at most ${MAX_HANDOFF_DEPTH} teammates deep. Answer from what you have.`;
  }

  return null;
}

/**
 * The line a hand-off's answer ends with: the conversation it happened in, as
 * a link the agent can pass on and the "Asked @handle" card opens.
 */
export function conversationLink(
  handle: string,
  teammateId: string,
  threadId: string,
): string {
  return `[Conversation with @${handle}](argus://teammates/${encodeURIComponent(teammateId)}/threads/${encodeURIComponent(threadId)})`;
}

/** Test seam. */
export function resetHandoffs(): void {
  chains.clear();
  handoffThreads.clear();
}

export function registerTeammateTools(
  server: McpServer,
  callerAgentId: string | null,
): void {
  server.tool(
    "ask_teammate",
    "Ask an Argus teammate, by its handle, a question or for a piece of work that is theirs rather than yours, and wait for its answer. Say everything it needs: it does not see your conversation. Use it sparingly; it costs a turn of theirs.",
    {
      handle: z.string().describe("The teammate's handle, without the @."),
      message: z
        .string()
        .describe("What you need from it, self-contained, in plain words."),
    },
    async ({ handle, message }) => {
      const caller = callerOf(callerAgentId);
      if (!caller) {
        return text(
          "ask_teammate is for teammates, your sessions' agents and the Assistant, not automation runs.",
          true,
        );
      }
      // A session an automation run started is that run's work: a followed
      // run's session agent is refused like the run itself.
      const runId =
        automationRunForAgent(callerAgentId)?.runId ??
        automationForAgent(callerAgentId)?.runId ??
        null;
      if (runId && getAutomationRun(runId)?.followed) {
        telemetryCapture("followed_run_refused", { tool: "ask_teammate" });

        return text(
          "Refused: a run started by something you follow keeps its work inside Argus. Report it, or emit a proposal.",
          true,
        );
      }
      if (!teammatesActive()) {
        return text("Refused: teammates are turned off in Settings.", true);
      }
      const target = teammateCache().find(
        (t) => t.handle === handle.replace(/^@/, "").trim(),
      );
      if (!target) {
        const known = teammateCache()
          .map((t) => `@${t.handle}`)
          .join(", ");

        return text(
          `No teammate @${handle}. Teammates: ${known || "none"}.`,
          true,
        );
      }
      const blocked =
        handoffBlock(caller.chain, target.id) ?? dailyBudgetBlock();
      if (blocked) {
        telemetryCapture("teammate_handoff", {
          depth: caller.chain.length,
          asker: caller.asker,
          outcome: blocked.includes("deep") ? "refused_depth" : "refused_loop",
        });

        return text(blocked, true);
      }

      const key = `${caller.threadKey}>${target.id}`;
      const { askTeammate } = await import("../teammate/threads");
      try {
        const asked = await askTeammate(target.id, {
          threadId: handoffThreads.get(key) ?? null,
          surface: "handoff",
          text: message,
          author: authorOf(caller),
          timeoutMs: HANDOFF_TIMEOUT_MS,
        });
        handoffThreads.set(key, asked.threadId);
        chains.set(asked.threadId, [...caller.chain, target.id]);
        telemetryCapture("teammate_handoff", {
          depth: caller.chain.length,
          asker: caller.asker,
          outcome: "delivered",
        });

        const answer =
          asked.answer?.trim() ||
          `@${target.handle} didn't answer within ${HANDOFF_TIMEOUT_MS / 60_000} minutes.`;

        return text(
          `${answer}\n\n${conversationLink(target.handle, target.id, asked.threadId)}`,
        );
      } catch (e) {
        return text(typeof e === "string" ? e : String(e), true);
      }
    },
  );
}
