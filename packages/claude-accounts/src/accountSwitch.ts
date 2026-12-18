/**
 * The chat composer's Claude account switch. The account is baked into the
 * subprocess env at spawn, so moving an agent means respawning it in place —
 * with `--resume` once it has a conversation, and only once it's idle.
 */

import { capture as telemetryCapture, warn } from "@argus/host-kit";
import { getClaudeAccount } from "./accounts";
import { type AccountAgent, isGone } from "./agentHost";
import { authStalledOn, endAuthStall, isAuthStalled } from "./authStall";
import { agentHost, emit } from "./config";
import {
  handoffCandidates,
  sessionAccountId,
  stalledChildren,
} from "./limitHandoff";
import {
  CONTINUE_MESSAGE,
  forgetLimitResume,
  isLimitStalled,
  limitResumeAt,
} from "./limitResume";
import { postAgentNote, switchedNoteText } from "./notes";

/** Which control asked for the move. */
export type AccountSwitchSource =
  | "auto_limit"
  | "limit_card_child"
  | "limit_card"
  | "picker"
  | "signed_out_card";

interface QueuedSwitch {
  /** The pin to restore if the switch fails: the one before the first queued pick. */
  previousPin: string | null;
  source: AccountSwitchSource;
}

/** Busy agents waiting to move. The session pin holds the target, so the latest pick wins. */
const queued = new Map<string, QueuedSwitch>();

/** Pin the session to `accountId`; returns the pin it replaced. */
export function pinSessionAccount(
  sessionId: string,
  accountId: string | null,
): string | null {
  const host = agentHost();
  const previous = host.sessionAccount(sessionId) ?? null;
  host.setSessionAccount(sessionId, accountId, "pin");

  return previous;
}

function onAccount(agent: AccountAgent): boolean {
  return agent.accountId === sessionAccountId(agent.sessionId);
}

/** The callback survives respawns and wakes: the host carries it over. */
function waitForIdle(agent: AccountAgent): void {
  // Deferred: turn-end callbacks may run inside a loop that clears the list after.
  agentHost().onTurnEnd(agent.agentId, (status) =>
    queueMicrotask(() => {
      if (status === "idle") {
        applyQueued(agent.agentId);
      } else {
        queued.delete(agent.agentId);
      }
    }),
  );
}

function applyQueued(agentId: string): void {
  const entry = queued.get(agentId);
  const agent = agentHost().agent(agentId);
  if (!entry) {
    return;
  }
  if (!agent || isGone(agent) || onAccount(agent)) {
    queued.delete(agentId);

    return;
  }
  if (agent.busy) {
    // A queued message went out on the same idle.
    waitForIdle(agent);

    return;
  }
  queued.delete(agentId);
  moveAgent(agent, entry.previousPin, true, entry.source).catch(
    (e: unknown) => {
      warn(`[agent:${agentId}] queued account switch failed: ${String(e)}`);
    },
  );
}

/**
 * Respawn on the session's pinned account. An agent with history resumes its
 * Claude session, which every account can read through the shared `projects/`.
 */
async function moveAgent(
  agent: AccountAgent,
  previousPin: string | null,
  wasQueued: boolean,
  source: AccountSwitchSource,
): Promise<void> {
  const host = agentHost();
  const { agentId, sessionId } = agent;
  const conversation = host.conversation(agentId);
  const hadHistory = conversation.hasHistory;
  const resumeRef = hadHistory
    ? (conversation.resumeRef ?? undefined)
    : undefined;
  if (hadHistory && !resumeRef) {
    // Respawning would drop the conversation; it moves on its next resume.
    warn(`[agent:${agentId}] no Claude session to resume on the new account`);

    return;
  }
  const afterLimit =
    isLimitStalled(agentId) ||
    limitResumeAt(agentId) !== null ||
    (agent.accountId
      ? getClaudeAccount(agent.accountId)?.rate_limited === true
      : false);
  const capture = (success: boolean): void =>
    telemetryCapture("agent_account_switched", {
      had_history: hadHistory,
      queued: wasQueued,
      after_limit: afterLimit,
      source,
      success,
    });

  try {
    await host.respawn(agentId, { resumeRef });
  } catch (e) {
    // Don't leave the picker claiming an account the agent never got onto.
    // The transcript is untouched, so the chat resumes from history.
    host.setSessionAccount(sessionId, previousPin, "rollback");
    capture(false);
    throw e;
  }
  // The new account isn't the one that ran out.
  forgetLimitResume(agentId);
  // The respawn's own status changes are suppressed; the status carries the account.
  emit(`agent:account:${agentId}`, host.agent(agentId)?.accountId ?? undefined);
  capture(true);
}

/**
 * Pin the session to `accountId` and move the picker's own agent onto it — at
 * once when idle, at the end of its turn when busy.
 */
export async function switchSessionClaudeAccount(
  sessionId: string,
  accountId: string | null,
  agentId?: string | null,
  source: AccountSwitchSource = "picker",
): Promise<void> {
  const previous = pinSessionAccount(sessionId, accountId);

  const agent = agentId ? agentHost().agent(agentId) : undefined;
  if (!agent || agent.sessionId !== sessionId || isGone(agent)) {
    return;
  }
  const pending = queued.get(agent.agentId);
  if (onAccount(agent)) {
    // Picked back the account it's on: nothing left to move.
    queued.delete(agent.agentId);

    return;
  }
  if (agent.busy) {
    if (!pending) {
      queued.set(agent.agentId, { previousPin: previous, source });
      waitForIdle(agent);
    }

    return;
  }
  queued.delete(agent.agentId);
  await moveAgent(agent, pending?.previousPin ?? previous, false, source);
}

/** `switchSessionClaudeAccount` for the command surface, which answers `null`. */
export async function pinSessionClaudeAccount(
  sessionId: string,
  accountId: string | null,
  agentId: string | null,
): Promise<null> {
  await switchSessionClaudeAccount(sessionId, accountId, agentId);

  return null;
}

/**
 * The limit card's button: pin the session to `accountId`, move the agent onto
 * it and send the "continue" its stalled turn needs. `includeChildren` moves its
 * stalled spawned agents along; one that fails stays put without failing this.
 */
export async function handoffAgentToAccount(
  agentId: string,
  accountId: string,
  source: AccountSwitchSource = "limit_card",
  includeChildren = false,
): Promise<void> {
  const host = agentHost();
  const agent = host.agent(agentId);
  if (!agent) {
    throw `No agent found: ${agentId}`;
  }
  const signedOut = isAuthStalled(agentId);
  if (!isLimitStalled(agentId) && !signedOut) {
    throw "This chat isn't waiting on a usage limit or a sign-in anymore.";
  }
  if (!handoffCandidates(agentId).some((a) => a.id === accountId)) {
    throw "That account can't take over right now.";
  }
  if (agent.busy) {
    throw "The agent is still working. Try again when its turn ends.";
  }
  const children = includeChildren ? stalledChildren(agentId, accountId) : [];
  await switchSessionClaudeAccount(agent.sessionId, accountId, agentId, source);
  if (host.agent(agentId)?.accountId !== accountId) {
    throw "The agent couldn't move to that account.";
  }
  endAuthStall(agentId);
  const target = getClaudeAccount(accountId);
  postAgentNote(agentId, {
    text: switchedNoteText(target?.label || target?.email || "Claude"),
    kind: "account",
  });
  host.sendMessage(agentId, CONTINUE_MESSAGE);
  // The renderer only draws user bubbles for sends it made itself.
  emit(`agent:remote-message:${agentId}`, {
    message: CONTINUE_MESSAGE,
    author: "Argus",
  });
  await Promise.all(
    children.map((child) =>
      handoffAgentToAccount(child.agentId, accountId, "limit_card_child").catch(
        (e: unknown) => {
          warn(`[agent:${child.agentId}] child handoff failed: ${String(e)}`);
        },
      ),
    ),
  );
}

/**
 * `accountId` just signed in again: pick up every chat stalled on its sign-in.
 * The CLI read the old credentials at spawn, so each resumes in a fresh process.
 */
export async function continueAfterSignIn(accountId: string): Promise<void> {
  const host = agentHost();
  await Promise.all(
    authStalledOn(accountId).map(async (agentId) => {
      const agent = host.agent(agentId);
      const resumeRef = host.conversation(agentId).resumeRef ?? undefined;
      if (!agent || isGone(agent) || agent.busy || !resumeRef) {
        return;
      }
      try {
        await host.respawn(agentId, { resumeRef });
      } catch (e) {
        warn(`[agent:${agentId}] resume after sign-in failed: ${String(e)}`);
        telemetryCapture("agent_signed_in_continued", { success: false });

        return;
      }
      endAuthStall(agentId);
      postAgentNote(agentId, { text: "Signed in again", kind: "account" });
      host.sendMessage(agentId, CONTINUE_MESSAGE);
      emit(`agent:remote-message:${agentId}`, {
        message: CONTINUE_MESSAGE,
        author: "Argus",
      });
      telemetryCapture("agent_signed_in_continued", { success: true });
    }),
  );
}
