/**
 * What a viewer asks of a conversation the host folds: send a message, rewind
 * to one, fork from one, rename, dismiss a list, clear. A viewer only holds a
 * page of the history, so anything that needs the whole of it happens here.
 */

import type { AgentSession } from "../models";
import type { LlmRunner } from "@argus/agent-runner";
import { liveConversation } from "@argus/conversation/live";
import { fromSavedMessages } from "@argus/conversation/reducer";
import type {
  AgentConversation,
  ConversationDutyRun,
  ConversationMessage,
  ConversationQuote,
  ImageAttachment,
} from "@argus/conversation/types";
import type { ForkReplayOp } from "@argus/remote-protocol";
import { emitHostEvent } from "@argus/host/bus";
import { appState } from "../../../state";
import {
  mentionedPaths,
  withAttachedDocumentText,
} from "../../file/attachedDocuments";
import { capture as telemetryCapture } from "../../telemetry/telemetry";
import { restoreAgentAtTurn, sendAgentMessage } from "../agentService";
import { createCheckpoint, restoreCheckpoint } from "../checkpoints";
import { transitionOf } from "../lifecycleState";
import {
  clearQueue,
  enqueueMessage,
  listQueue,
  unparkQueue,
} from "../messageQueue";
import { runnerCommandFor } from "../runnerCommand";
import { buildHistorySeed } from "../runnerHandoff/seed";
import { isRunnerSwitchPending } from "../runnerHandoff/switchPending";
import {
  changeConversation,
  isFolding,
  isInflight,
  recordUserMessage,
  reseedConversation,
  setInflight,
} from "./folded";
import { type QuoteRequest, resolveQuote, withQuote } from "./quote";
import { sourceUrl } from "./sourceUrl";

/**
 * Whether a turn is still in flight. Status alone understates it: the CLI
 * flips `session_state_changed` to idle between tool calls, so a message sent
 * on that reading lands mid-turn instead of waiting its place in the queue.
 */
export function isAgentWorking(agent: AgentSession): boolean {
  return (
    agent.status === "running" ||
    agent.status === "requires_action" ||
    agent.inflightPrompts > 0
  );
}

/**
 * A live turn the runner can fold a message into. Not while it waits on a question
 * (typing there isn't the answer) or while its process is paused or restarting.
 */
function canJoinTurn(agentId: string, agent: AgentSession): boolean {
  const asking = (appState.agentPendingPermissions.get(agentId)?.size ?? 0) > 0;

  return (
    agent.runner.capabilities().supportsMidTurnMessages === true &&
    (agent.status === "running" || agent.inflightPrompts > 0) &&
    agent.status !== "requires_action" &&
    !asking &&
    agent.paused !== true &&
    transitionOf(agentId) === null
  );
}

function requireAgent(agentId: string): AgentSession {
  const agent = appState.agents.get(agentId);
  if (!agent) {
    throw `No agent found: ${agentId}`;
  }

  return agent;
}

function requireConversation(agentId: string): AgentConversation {
  const conv = liveConversation(agentId);
  if (!conv) {
    throw `No conversation for agent ${agentId}`;
  }

  return conv;
}

export interface SubmittedMessage {
  /** Who sent it, when not the engineer at this host. */
  author?: string;
  /** The Slack message or Linear comment it came from; only http(s) is kept. */
  authorUrl?: string;
  /** What the transcript shows, when it differs from what the agent gets. */
  displayText?: string;
  /** The host's owner sent it; a teammate's turn then runs without its ceiling. */
  fromOwner?: boolean;
  /** An agent or a duty run wrote it, not a person: it gets no teammate-mention note. A duty run always is. */
  fromAgent?: boolean;
  /** Marks a finished duty run handed to its teammate; never queued. */
  dutyRun?: ConversationDutyRun;
  images?: ImageAttachment[];
  /** An earlier message this one replies to; the agent gets it quoted ahead of `text`. */
  quote?: QuoteRequest;
  text: string;
}

/** The quote resolved against the chat, and the text the agent gets with it. */
export function quotedMessage(
  agentId: string,
  submitted: Omit<SubmittedMessage, "fromOwner">,
): Omit<SubmittedMessage, "fromOwner" | "quote"> & {
  quote?: ConversationQuote;
} {
  const { quote: request, ...rest } = submitted;
  if (!request) {
    return rest;
  }
  const quote = resolveQuote(requireConversation(agentId), request);
  telemetryCapture("agent_message_quoted", { quoted_role: quote.role });

  return {
    ...rest,
    displayText: rest.displayText ?? rest.text,
    text: withQuote(quote, rest.text),
    quote,
  };
}

/**
 * Send now, or queue behind the turn in flight — decided here, not by the
 * client, whose view of the agent's status can lag a turn that just started.
 * A sent message gets a worktree checkpoint and its bubble in the transcript.
 */
export async function submitAgentMessage(
  agentId: string,
  submitted: SubmittedMessage,
  {
    whenBusy = "mid_turn",
    documents,
    deviceId,
  }: {
    whenBusy?: "after_turn" | "mid_turn";
    documents?: "anywhere" | "worktree";
    /** The device the person sent it from; the front desk routes only what a person typed. */
    deviceId?: string;
  } = {},
): Promise<{ queued: boolean }> {
  const agent = requireAgent(agentId);
  if (deviceId && !submitted.quote && !submitted.dutyRun) {
    const { routeFrontDeskMessage } =
      await import("../../teammate/frontDeskRouting");
    if (await routeFrontDeskMessage(agentId, submitted, deviceId, documents)) {
      return { queued: false };
    }
  }
  const { fromOwner, ...unquoted } = submitted;
  const rest = quotedMessage(agentId, unquoted);
  const { noteTurnAuthor, OWNER_TURN_NOTE } =
    await import("../../teammate/ownerTurns");
  const tookOver = await noteTurnAuthor(agentId, fromOwner === true);
  let message = {
    ...rest,
    authorUrl: sourceUrl(rest.authorUrl),
    ...(tookOver
      ? {
          displayText: rest.displayText ?? rest.text,
          text: `${rest.text}\n\n${OWNER_TURN_NOTE}`,
        }
      : {}),
  };
  if (documents && mentionedPaths(message.text).length > 0) {
    const text = await withAttachedDocumentText(agent.sessionId, message.text, {
      anywhere: documents === "anywhere",
    });
    if (text !== message.text) {
      message = {
        ...message,
        displayText: message.displayText ?? message.text,
        text,
      };
    }
  }
  const fromAgent = message.fromAgent === true || Boolean(message.dutyRun);
  const shownAs = {
    displayText: message.displayText,
    author: message.author,
    authorUrl: message.authorUrl,
    fromAgent,
  };
  const working = isAgentWorking(agent) || isInflight(agentId);
  // Like the terminal: a message typed mid-turn joins it at the next tool boundary.
  if (working && whenBusy === "mid_turn" && canJoinTurn(agentId, agent)) {
    if (isFolding(agentId)) {
      recordUserMessage(agentId, message.displayText ?? message.text, {
        author: message.author,
        authorUrl: message.authorUrl,
        images: message.images,
        quote: message.quote,
        sent: message.text,
      });
      setInflight(agentId, true);
    }
    sendAgentMessage(agentId, message.text, message.images, {
      ...shownAs,
      steer: true,
    });
    if (!isFolding(agentId)) {
      emitHostEvent(`agent:remote-message:${agentId}`, {
        message: message.displayText ?? message.text,
        images: message.images,
        author: message.author ?? null,
        authorUrl: message.authorUrl ?? null,
        quote: message.quote ?? null,
        sent: message.text,
      });
    }
    telemetryCapture("busy_message_sent", { delivery: "mid_turn" });

    return { queued: false };
  }
  if (
    working ||
    listQueue(agentId).length > 0 ||
    isRunnerSwitchPending(agentId)
  ) {
    enqueueMessage(agentId, { ...message, fromAgent });
    // Sending is the retry a failed wake waits for.
    unparkQueue(agentId);

    return { queued: true };
  }
  if (!isFolding(agentId)) {
    // A UI still folds this conversation; it records the bubble from this.
    sendAgentMessage(agentId, message.text, message.images, shownAs);
    emitHostEvent(`agent:remote-message:${agentId}`, {
      message: message.displayText ?? message.text,
      images: message.images,
      author: message.author ?? null,
      authorUrl: message.authorUrl ?? null,
      quote: message.quote ?? null,
      sent: message.text,
    });

    return { queued: false };
  }
  // Claimed before the await, so a second submit queues instead.
  setInflight(agentId, true);
  let checkpointId: string | undefined;
  try {
    checkpointId = (await createCheckpoint(agent.sessionId)).id;
  } catch {
    // A checkpoint is a nicety; the send goes ahead without one.
  }
  recordUserMessage(agentId, message.displayText ?? message.text, {
    author: message.author,
    authorUrl: message.authorUrl,
    checkpointId,
    dutyRun: message.dutyRun,
    images: message.images,
    quote: message.quote,
    sent: message.text,
  });
  try {
    sendAgentMessage(agentId, message.text, message.images, shownAs);
  } catch (e) {
    setInflight(agentId, false);
    throw e;
  }

  return { queued: false };
}

function userTurnsBefore(messages: ConversationMessage[], end: number): number {
  let n = 0;
  for (let i = 0; i < end; i++) {
    if (messages[i]!.role === "user") {
      n += 1;
    }
  }

  return n;
}

function indexOfMessage(conv: AgentConversation, messageId: string): number {
  const idx = conv.messages.findIndex((m) => m.id === messageId);
  if (idx < 0) {
    throw "Message not found";
  }

  return idx;
}

/**
 * Rewind the agent to just before one of the user's messages: the transcript
 * is cut there, the CLI respawns on a transcript forked at that turn (or, on a
 * runner that can't fork, fresh with the history before it as a seed), and the
 * queue (written against turns that no longer exist) is dropped. `resend`
 * sends an edited message in its place; `restoreFiles` also puts the worktree
 * back to the message's checkpoint.
 */
export async function rewindAgent(
  agentId: string,
  messageId: string,
  options: {
    resend?: { images?: ImageAttachment[]; text: string };
    restoreFiles?: boolean;
  } = {},
): Promise<{ claude_session_id: string | null; restoredPrompt: string }> {
  const agent = requireAgent(agentId);
  // Before the transcript is cut: a refusal afterwards would lose turns.
  requireTranscriptFork(agent.runner);
  const conv = requireConversation(agentId);
  const claudeSessionId = conv.sessionId ?? null;
  const idx = indexOfMessage(conv, messageId);
  const target = conv.messages[idx]!;
  if (target.role !== "user") {
    throw "Only user messages can be restored from";
  }
  if (options.restoreFiles && !target.checkpointId) {
    throw "This message has no checkpoint to restore from";
  }
  const { resend } = options;
  setInflight(agentId, Boolean(resend));
  changeConversation(agentId, (c) => ({
    ...c,
    sessionId: undefined,
    resuming: false,
    lastEventType: resend ? "user_sent" : undefined,
    messages: [
      ...c.messages.slice(0, idx),
      ...(resend
        ? [
            {
              id: crypto.randomUUID(),
              role: "user" as const,
              textBlocks: [resend.text],
              toolCalls: [],
              timestamp: Date.now(),
              images: resend.images?.length ? resend.images : undefined,
              command: runnerCommandFor(agentId, resend.text),
            },
          ]
        : []),
    ],
  }));
  clearQueue(agentId);

  const result = await restoreAgentAtTurn({
    agentId,
    sourceClaudeSessionId: claudeSessionId,
    keepTurnNumber: userTurnsBefore(conv.messages, idx),
    cutoffTimestampMs: target.timestamp,
    seed: historySeed(conv.messages.slice(0, idx), agent.runner),
    resending: Boolean(resend),
  });
  if (options.restoreFiles && target.checkpointId) {
    await restoreCheckpoint(agent.sessionId, target.checkpointId);
  }
  changeConversation(agentId, (c) => ({
    ...c,
    sessionId: result.claude_session_id ?? undefined,
  }));
  if (resend) {
    sendAgentMessage(agentId, resend.text, resend.images);
  }

  return {
    claude_session_id: result.claude_session_id,
    restoredPrompt: target.textBlocks.join("\n\n"),
  };
}

/** Rewind and fork rebuild the CLI's transcript, natively or from a seed. */
/** A client chose "send after this turn"; counted only when there was a turn to wait for. */
export function noteQueuedByClient(agentId: string): void {
  const agent = appState.agents.get(agentId);
  if (agent && (isAgentWorking(agent) || isInflight(agentId))) {
    telemetryCapture("busy_message_sent", { delivery: "after_turn" });
  }
}

export function requireTranscriptFork(runner: LlmRunner): void {
  if (!runner.capabilities().supportsTranscriptFork) {
    throw `${runner.displayName} can't rewind or fork a conversation`;
  }
}

/** Claude Code replays its last turn on `--resume`; other runners don't. */
export function isClaudeRunner(runner: LlmRunner): boolean {
  return (runner.baseRunnerId ?? runner.id) === "claude-code";
}

/** The history up to a point, for an agent that starts without it. */
export function historySeed(
  messages: ConversationMessage[],
  runner: LlmRunner,
): string {
  return buildHistorySeed(messages, runner.displayName).text;
}

export interface AgentForkPoint {
  claudeSessionId: string | null;
  model?: string;
  /** Edits and writes up to the fork, to replay onto the fork's worktree. */
  replayOps: ForkReplayOp[];
  timestampMs: number;
  title?: string;
  /** User turns up to and including the fork message. */
  turnNumber: number;
}

/** What forking at `messageId` needs from the whole history. */
export function agentForkPoint(
  agentId: string,
  messageId: string,
): AgentForkPoint {
  const conv = requireConversation(agentId);
  const idx = indexOfMessage(conv, messageId);

  return {
    claudeSessionId: conv.sessionId ?? null,
    model: conv.model,
    replayOps: collectReplayOps(conv.messages, idx),
    timestampMs: conv.messages[idx]!.timestamp,
    title: conv.title,
    turnNumber: userTurnsBefore(conv.messages, idx + 1),
  };
}

/** The chat through the fork message, for a runner that can't fork natively. */
export function forkSeed(agentId: string, messageId: string): string {
  const conv = requireConversation(agentId);
  const idx = indexOfMessage(conv, messageId);

  return historySeed(
    conv.messages.slice(0, idx + 1),
    requireAgent(agentId).runner,
  );
}

/**
 * Give a freshly started fork the history up to and including the fork
 * message. `replays` skips the turn Claude Code replays on `--resume`.
 */
export function seedForkedConversation(
  agentId: string,
  from: { agentId: string; throughMessageId: string },
  resumeSessionId: string | undefined,
  replays = resumeSessionId != null,
): void {
  const source = requireConversation(from.agentId);
  const idx = indexOfMessage(source, from.throughMessageId);
  reseedConversation(
    agentId,
    fromSavedMessages(source.messages.slice(0, idx + 1), {
      model: source.model,
      sessionId: resumeSessionId,
      resuming: replays,
      title: source.title,
    }),
  );
}

export function setConversationTitle(agentId: string, title: string): void {
  requireAgent(agentId);
  changeConversation(agentId, (c) => ({ ...c, title }));
}

/** Hide the todo or task list until the agent writes a new one. */
export function dismissConversationList(
  agentId: string,
  list: "tasks" | "todos",
): void {
  changeConversation(agentId, (c) =>
    list === "todos" ? { ...c, todos: null } : { ...c, tasks: null },
  );
}

/** Empty the transcript; the CLI keeps its context. */
export function clearConversation(agentId: string): void {
  changeConversation(agentId, (c) => ({
    ...c,
    messages: [],
    todos: null,
    tasks: null,
    taskOrder: undefined,
  }));
}

/**
 * Edit/Write/MultiEdit calls up to the fork point. The fork's worktree is
 * reset to the newest commit before the fork message, then these replay the
 * uncommitted changes made between that commit and the message.
 */
function collectReplayOps(
  messages: ConversationMessage[],
  upToIdx: number,
): ForkReplayOp[] {
  const ops: ForkReplayOp[] = [];
  for (let i = 0; i <= upToIdx; i++) {
    const msg = messages[i]!;
    for (const tc of msg.toolCalls) {
      if (tc.isError) {
        continue;
      }
      const op = replayOp(tc.name, tc.input, msg.timestamp);
      if (op) {
        ops.push(op);
      }
    }
  }

  return ops;
}

function replayOp(
  name: string,
  input: Record<string, unknown>,
  timestampMs: number,
): ForkReplayOp | null {
  const filePath = input.file_path;
  if (typeof filePath !== "string") {
    return null;
  }
  if (name === "Write" && typeof input.content === "string") {
    return { type: "write", filePath, content: input.content, timestampMs };
  }
  if (
    name === "Edit" &&
    typeof input.old_string === "string" &&
    typeof input.new_string === "string"
  ) {
    return {
      type: "edit",
      filePath,
      oldString: input.old_string,
      newString: input.new_string,
      replaceAll: input.replace_all === true,
      timestampMs,
    };
  }
  if (name === "MultiEdit" && Array.isArray(input.edits)) {
    const edits = input.edits.flatMap((e) => {
      const rec = e as Record<string, unknown>;

      return typeof rec.old_string === "string" &&
        typeof rec.new_string === "string"
        ? [
            {
              oldString: rec.old_string,
              newString: rec.new_string,
              replaceAll: rec.replace_all === true,
            },
          ]
        : [];
    });

    return edits.length > 0
      ? { type: "multiEdit", filePath, edits, timestampMs }
      : null;
  }

  return null;
}
