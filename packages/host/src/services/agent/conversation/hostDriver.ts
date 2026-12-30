/**
 * The one owner of every agent's conversation: it folds the stream, records
 * the user's messages, drains the queue, saves chat history, titles and
 * notifies. Clients only view it — a page from `./live`, then its deltas.
 */

import type { AgentInfo } from "../models";
import {
  findInMessages,
  withBackgroundSettled,
} from "@argus/conversation/background";
import { flushLive } from "@argus/conversation/live";
import {
  isAwaitingAnswerTool,
  withPromptsExpired,
} from "@argus/conversation/prompts";
import {
  reduceEvent,
  withCapabilities,
  withInjectedPrompt,
  withNote,
  withPermissionPending,
  withSystemMessage,
} from "@argus/conversation/reducer";
import type {
  AgentCapabilities,
  AgentConversation,
  ConversationMessage,
  ConversationNote,
  ConversationQuote,
  ImageAttachment,
  LlmStreamEvent,
  PermissionRequest,
} from "@argus/conversation/types";
import {
  type WakeFailure,
  withWakeFailure,
} from "@argus/conversation/wakeFailure";
import { addHostEventSink } from "@argus/host/bus";
import { warn } from "@argus/host/logger";
import { appState } from "../../../state";
import { cancelSecretRequest } from "../../secretRequest/requests";
import {
  flushLastMessage,
  stampAgentMessage,
  stampUserMessage,
} from "../../session/lastMessage";
import {
  noteSubagentStarted,
  subagentIdFromResult,
} from "../../session/spawnedWorktrees";
import { markSessionUnread } from "../../session/triage";
import { teammateThreadForSession } from "../../teammate/threadSessions";
import { capture as telemetryCapture } from "../../telemetry/telemetry";
import { emitMcpSystemMessage, sendAgentMessage } from "../agentService";
import {
  noteTurnEnded,
  observeAttributionEvent,
} from "../attribution/attribution";
import { createCheckpoint, recordTurnEnd } from "../checkpoints";
import {
  dequeueMessage,
  isQueueParked,
  listQueue,
  promoteQueuedMessage,
  type QueuedMessage,
  unparkQueue,
  wasShown,
} from "../messageQueue";
import {
  childAnswered,
  childNeedsAnswer,
  childRunning,
  childStopped,
  parentFreed,
  parentGone,
  setParentCallbackSink,
} from "../parentCallbacks";
import { agentsReattached } from "../reattach";
import { runnerCommandFor } from "../runnerCommand";
import { isRunnerSwitchPending } from "../runnerHandoff/switchPending";
import { isSessionViewed } from "../warmPolicy";
import { observeArtifactCalls } from "./artifactTelemetry";
import { parseCliDiagnostic } from "./cliDiagnostics";
import { setPinnedDraftSink } from "./drafts";
import {
  conversationOf,
  maybeGenerateTitle,
  save,
  setHostFolding,
  type Tracked,
  track,
  trackedAgentIds,
  trackedEntry,
  untrack,
  update,
  userMessage,
} from "./folded";
import { clearFollowUps, suggestFollowUps } from "./followUps";
import {
  notifyFinished,
  notifyPrompt,
  notifyTeammateMessage,
} from "./hostNotifications";
import { placePinnedReply, unpinReply, withPinnedText } from "./pinnedReply";
import { linkTurnReferences } from "./referenceLinks";

const AWAITING_ANSWER_GRACE_MS = 750;
const PERMISSION_RETRY_MS = 50;
const PERMISSION_RETRIES = 20;

let unsubscribe: (() => void) | null = null;

export function startHostConversations(): void {
  if (unsubscribe) {
    return;
  }
  setHostFolding(true);
  setParentCallbackSink({
    send: (parentId, text) =>
      sendAgentMessage(parentId, text, undefined, { fromAgent: true }),
    show: (parentId, text) =>
      emitMcpSystemMessage(parentId, {
        tool: "parent_callback",
        message: text,
        parentLabel: "Argus",
      }),
    reattached: agentsReattached,
  });
  setPinnedDraftSink((agentId, text) => {
    const entry = trackedEntry(agentId);
    if (entry) {
      update(agentId, entry, (c) => withPinnedText(agentId, c, text));
    }
  });
  unsubscribe = addHostEventSink((channel, args) => {
    try {
      route(channel, args[0]);
    } catch (e) {
      warn(`[conversations] ${channel}: ${String(e)}`);
    }
  });
  for (const agent of appState.agents.values()) {
    track(agent.agentId, agent.sessionId, agent.parentAgentId, agent.runner.id);
  }
}

/** Save every conversation and stop listening. */
export function stopHostConversations(): void {
  unsubscribe?.();
  unsubscribe = null;
  setPinnedDraftSink(null);
  setParentCallbackSink(null);
  setHostFolding(false);
  for (const agentId of trackedAgentIds()) {
    save(agentId);
    untrack(agentId);
  }
}

const AGENT_CHANNEL = /^agent:([a-z-]+):(.+)$/;

function route(channel: string, payload: unknown): void {
  if (channel === "agent:started") {
    started(payload as AgentInfo & { initial_prompt?: string });

    return;
  }
  const match = AGENT_CHANNEL.exec(channel);
  if (!match) {
    return;
  }
  const [, kind, agentId] = match;
  const entry = trackedEntry(agentId!);
  if (!entry) {
    return;
  }
  const id = agentId!;
  switch (kind) {
    case "event":
      streamLine(id, entry, payload as string);
      break;
    case "status":
      statusChanged(id, entry, payload as string);
      break;
    case "exit":
      childStopped(id, payload === 0 ? "stopped" : "error");
      parentGone(id);
      entry.inflight = false;
      flushStderr(id, entry, payload as number);
      update(id, entry, (c) =>
        withPromptsExpired(withBackgroundSettled(c, Date.now())),
      );
      save(id);
      flushLive(id);
      break;
    case "queue":
      if (appState.agents.get(id)?.status === "idle") {
        trySendNextQueued(id, entry);
      }
      break;
    case "permission":
      permissionRequested(id, entry, payload as PermissionRequest, 0);
      break;
    case "permission-cancel":
    case "permission-resolved":
      childAnswered(id, (payload as { tool_use_id: string }).tool_use_id);
      update(id, entry, (c) =>
        withPermissionPending(
          c,
          (payload as { tool_use_id: string }).tool_use_id,
          false,
        ),
      );
      break;
    case "capabilities":
      update(id, entry, (c) =>
        withCapabilities(c, payload as AgentCapabilities),
      );
      trySendNextQueued(id, entry);
      break;
    case "model-changed":
      update(id, entry, (c) => ({ ...c, model: payload as string }));
      break;
    case "mcp-message":
      injected(id, entry, payload as McpMessage);
      break;
    case "remote-message": {
      // Sent straight to the CLI by the gateway or an automation.
      const { message, images, author, authorUrl, quote, sent } =
        payload as RemoteMessage;
      entry.inflight = true;
      userMessage(id, entry, message, {
        images,
        author: author ?? undefined,
        authorUrl: authorUrl ?? undefined,
        quote: quote ?? undefined,
        sent: sent ?? undefined,
      });
      break;
    }
    case "paused":
      // Either way a new process is next; the old one's stderr explains nothing.
      if (payload === true) {
        entry.stderrTail = undefined;
      }
      break;
    case "wake-failed": {
      const tail = entry.stderrTail;
      entry.stderrTail = undefined;
      update(id, entry, (c) =>
        withWakeFailure(c, payload as WakeFailure, tail),
      );
      break;
    }
    case "stderr":
      stderr(id, entry, payload as string);
      break;
    case "note": {
      const note = payload as {
        text: string;
        kind: ConversationNote["kind"];
        route?: string;
      };
      update(id, entry, (c) => withNote(c, note.text, note.kind, note.route));
      break;
    }
  }
}

interface McpMessage {
  images?: ImageAttachment[];
  message: string;
  parentAgentId?: string;
  parentLabel?: string;
  timestamp?: number;
  tool: NonNullable<ConversationMessage["source"]>["tool"];
}

interface RemoteMessage {
  author?: string | null;
  authorUrl?: string | null;
  images?: ImageAttachment[];
  message: string;
  quote?: ConversationQuote | null;
  /** What went to the agent, when `message` is only what the bubble shows. */
  sent?: string | null;
}

function started(info: AgentInfo & { initial_prompt?: string }): void {
  if (!info?.agent_id) {
    return;
  }
  const entry = track(
    info.agent_id,
    info.session_id,
    info.parent_agent_id,
    info.runner_id,
  );
  if (info.capabilities) {
    update(info.agent_id, entry, (c) =>
      withCapabilities(c, info.capabilities as unknown as AgentCapabilities),
    );
  }
  if (info.initial_prompt) {
    // The prompt is already on its way to the CLI; its bubble comes from the
    // mcp/remote message that announces it.
    entry.inflight = true;
    maybeGenerateTitle(info.agent_id, entry, info.initial_prompt);
  }
}

/** Counts the turns an agent takes on its own: a divider just went in, at the turn's end or its start. */
function observeWake(
  before: AgentConversation,
  after: AgentConversation,
): void {
  if (after.messages.length !== before.messages.length + 1) {
    return;
  }
  const at = before.wakeTurnStart ?? before.messages.length;
  const wake = after.messages[at]?.wake;
  if (wake && !before.messages[at]?.wake) {
    telemetryCapture("agent_self_started", { reason: wake.reason });
  }
}

/** A subagent that may get a worktree of its own: remember which session it came from. */
function observeSubagents(
  sessionId: string,
  conv: AgentConversation,
  event: Extract<LlmStreamEvent, { type: "user" }>,
): void {
  for (const block of event.message.content ?? []) {
    const call = findInMessages(conv.messages, block.tool_use_id);
    if (call?.name !== "Agent" && call?.name !== "Task") {
      continue;
    }
    const text =
      typeof block.content === "string"
        ? block.content
        : JSON.stringify(block.content ?? "");
    const subagentId = subagentIdFromResult(text);
    if (subagentId) {
      noteSubagentStarted(sessionId, subagentId);
    }
  }
}

function streamLine(agentId: string, entry: Tracked, line: string): void {
  let event: LlmStreamEvent;
  try {
    event = JSON.parse(line) as LlmStreamEvent;
  } catch {
    return;
  }
  const before = conversationOf(agentId);
  update(agentId, entry, (c) =>
    placePinnedReply(agentId, c, reduceEvent(c, event), event),
  );
  observeWake(before, conversationOf(agentId));
  if (event.type === "user") {
    observeSubagents(entry.sessionId, before, event);
    for (const block of event.message.content ?? []) {
      if (block.type === "tool_result") {
        cancelSecretRequest(agentId, block.tool_use_id);
      }
    }
  }
  observeArtifactCalls(event);
  observeAttributionEvent(entry.sessionId, event);
  if (event.type === "assistant") {
    stampAgentMessage(entry.sessionId);
    for (const block of event.message.content ?? []) {
      if (block.type === "tool_use" && isAwaitingAnswerTool(block.name)) {
        notifyIfStillUnanswered(agentId, block.id, block.name);
      }
    }
  }
  // A result isn't the agent going idle; hold it until the turn ends.
  if (event.type === "result") {
    unpinReply(agentId);
    // The turn is over, so a prompt in it the runner isn't holding never gets an answer.
    const live = appState.agentPendingPermissions.get(agentId);
    update(agentId, entry, (c) =>
      withPromptsExpired(c, {
        live: (id) => live?.has(id) ?? false,
        topLevelOnly: true,
      }),
    );
    entry.finished = {
      durationMs: event.duration_ms,
      failed: event.subtype === "error",
    };
  }
}

function statusChanged(agentId: string, entry: Tracked, status: string): void {
  if (status === "running") {
    clearFollowUps(agentId, entry);
    childRunning(agentId);

    return;
  }
  if (status === "requires_action") {
    return;
  }
  if (status === "stopped" || status === "error") {
    parentGone(agentId);
    flushLastMessage(entry.sessionId);
    pinTurnEnd(agentId, entry);
    entry.inflight = false;
    update(agentId, entry, (c) =>
      withPromptsExpired(withBackgroundSettled(c, Date.now())),
    );
    save(agentId);
    untrack(agentId);

    return;
  }
  if (status !== "idle") {
    return;
  }
  entry.inflight = false;
  save(agentId);
  flushLastMessage(entry.sessionId);
  const finished = entry.finished;
  entry.finished = undefined;
  if (finished) {
    linkTurnReferences(agentId, entry);
  }
  // A queued message's checkpoint marks this turn's end itself.
  if (listQueue(agentId).length === 0) {
    pinTurnEnd(agentId, entry);
  }
  if (trySendNextQueued(agentId, entry)) {
    return;
  }
  parentFreed(agentId);
  childStopped(agentId, finished?.failed ? "error" : "idle");
  if (finished && entry.sessionId && !isSessionViewed(entry.sessionId)) {
    markSessionUnread(entry.sessionId);
  }
  if (finished) {
    const thread = teammateThreadForSession(entry.sessionId);
    if (thread) {
      notifyTeammateMessage(
        agentId,
        entry.sessionId,
        thread,
        conversationOf(agentId).messages,
        finished.failed,
      );
    } else {
      notifyFinished(
        agentId,
        entry.sessionId,
        conversationOf(agentId).title,
        finished.durationMs,
        finished.failed,
      );
    }
    if (!finished.failed) {
      suggestFollowUps(agentId, entry);
    }
  }
}

/** Snapshot the tree as the end of the agent's latest turn, for turn-scoped diffs. */
function pinTurnEnd(agentId: string, entry: Tracked): void {
  noteTurnEnded(entry.sessionId);
  const messages = conversationOf(agentId).messages;
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]!;
    if (message.role !== "user") {
      continue;
    }
    if (message.checkpointId) {
      recordTurnEnd(entry.sessionId, message.checkpointId).catch(
        () => undefined,
      );
    }

    return;
  }
}

function permissionRequested(
  agentId: string,
  entry: Tracked,
  request: PermissionRequest,
  attempt: number,
): void {
  if (attempt === 0) {
    childNeedsAnswer(agentId, request.tool_use_id, request.tool_name);
    notifyPrompt(
      agentId,
      entry.sessionId,
      conversationOf(agentId).title,
      request.tool_use_id,
      request.tool_name,
      true,
    );
  }
  const next = withPermissionPending(
    conversationOf(agentId),
    request.tool_use_id,
    true,
    request.tool_input,
  );
  if (next) {
    update(agentId, entry, () => next);

    return;
  }
  // The tool call may not be folded in yet (a nested subagent call).
  if (attempt < PERMISSION_RETRIES) {
    setTimeout(() => {
      if (trackedEntry(agentId) === entry) {
        permissionRequested(agentId, entry, request, attempt + 1);
      }
    }, PERMISSION_RETRY_MS);
  }
}

function notifyIfStillUnanswered(
  agentId: string,
  toolUseId: string,
  toolName: string,
): void {
  setTimeout(() => {
    const entry = trackedEntry(agentId);
    if (!entry) {
      return;
    }
    const answered = conversationOf(agentId).messages.some((m) =>
      m.toolCalls.some((tc) => tc.id === toolUseId && tc.result !== undefined),
    );
    if (!answered) {
      childNeedsAnswer(agentId, toolUseId, toolName);
      notifyPrompt(
        agentId,
        entry.sessionId,
        conversationOf(agentId).title,
        toolUseId,
        toolName,
        false,
      );
    }
  }, AWAITING_ANSWER_GRACE_MS);
}

function injected(agentId: string, entry: Tracked, payload: McpMessage): void {
  stampUserMessage(entry.sessionId);
  const command = runnerCommandFor(agentId, payload.message);
  update(agentId, entry, (c) =>
    withInjectedPrompt(c, {
      id: crypto.randomUUID(),
      role: "system",
      ...(command ? { command } : {}),
      textBlocks: [payload.message],
      toolCalls: [],
      images: payload.images?.length ? payload.images : undefined,
      timestamp: payload.timestamp ?? Date.now(),
      source: {
        kind: "mcp",
        tool: payload.tool,
        parentAgentId: payload.parentAgentId,
        parentLabel: payload.parentLabel,
      },
    }),
  );
}

const STDERR_TAIL = 20;

function stderr(agentId: string, entry: Tracked, line: string): void {
  if (!line) {
    return;
  }
  const diagnostic = parseCliDiagnostic(line);
  if (!diagnostic) {
    // Stderr is the CLI's log channel (MCP SDK notices etc.); it only explains anything once the process dies.
    const tail = (entry.stderrTail ??= []);
    tail.push(line);
    if (tail.length > STDERR_TAIL) {
      tail.shift();
    }

    return;
  }
  update(agentId, entry, (c) =>
    withSystemMessage(c, {
      id: crypto.randomUUID(),
      role: "system",
      tone: "warning",
      textBlocks: [diagnostic.title, ...diagnostic.details],
      toolCalls: [],
      timestamp: Date.now(),
    }),
  );
}

function flushStderr(agentId: string, entry: Tracked, exitCode: number): void {
  const tail = entry.stderrTail;
  entry.stderrTail = undefined;
  if (exitCode === 0 || !tail?.length) {
    return;
  }
  update(agentId, entry, (c) =>
    withSystemMessage(c, {
      id: crypto.randomUUID(),
      role: "system",
      tone: "error",
      textBlocks: [tail.join("\n")],
      toolCalls: [],
      timestamp: Date.now(),
    }),
  );
}

/**
 * Send a queued message ahead of the rest. A busy agent gets it mid-turn: the
 * CLI folds it in at the next tool boundary, or runs it straight after.
 */
export async function sendQueuedMessageNow(
  agentId: string,
  id: string,
): Promise<{ mid_turn: boolean }> {
  const agent = appState.agents.get(agentId);
  if (!agent) {
    throw `No agent found: ${agentId}`;
  }
  const entry = trackedEntry(agentId);
  // Read before the promote: its queue event drains an idle agent at once.
  const busy = agent.status !== "idle" || Boolean(entry?.inflight);
  if (!promoteQueuedMessage(agentId, id)) {
    throw `No queued message ${id} for ${agentId}`;
  }
  unparkQueue(agentId);
  const live = agent.status !== "stopped" && agent.status !== "error";
  if (live && entry) {
    if (busy) {
      sendMidTurn(agentId, entry);
      telemetryCapture("queued_message_sent_now", { mid_turn: true });

      return { mid_turn: true };
    }
    trySendNextQueued(agentId, entry);
  }
  telemetryCapture("queued_message_sent_now", { mid_turn: false });

  return { mid_turn: false };
}

/** What a queued message's bubble shows, should its send fail. */
function shownAs(message: QueuedMessage): {
  displayText?: string;
  author?: string;
  authorUrl?: string;
  fromAgent?: boolean;
} {
  return {
    displayText: message.display_text,
    author: message.author,
    authorUrl: message.author_url,
    fromAgent: message.from_agent,
  };
}

/**
 * Write the head of the queue into the running turn. No checkpoint: the turn
 * is mid-edit. The CLI reports one idle for the lot, and the queue drains then.
 */
function sendMidTurn(agentId: string, entry: Tracked): void {
  const next = listQueue(agentId)[0];
  if (!next) {
    return;
  }
  // Sent before the dequeue, so a failed write leaves it queued.
  sendAgentMessage(agentId, next.text, next.images, {
    steer: true,
    ...shownAs(next),
  });
  entry.inflight = true;
  dequeueMessage(agentId);
  if (wasShown(next)) {
    return;
  }
  userMessage(agentId, entry, next.display_text ?? next.text, {
    images: next.images,
    author: next.author,
    authorUrl: next.author_url,
    quote: next.quote,
    sent: next.text,
  });
}

/**
 * Send the next queued message, if the agent has nothing in flight. Claims
 * `inflight` before anything awaits, so overlapping idle and capability
 * signals can't dispatch two messages into one turn.
 */
function trySendNextQueued(agentId: string, entry: Tracked): boolean {
  if (
    entry.inflight ||
    isQueueParked(agentId) ||
    isRunnerSwitchPending(agentId) ||
    listQueue(agentId).length === 0
  ) {
    return false;
  }
  // Claimed before the dequeue: its queue event re-enters here synchronously.
  entry.inflight = true;
  const next = dequeueMessage(agentId);
  if (!next) {
    entry.inflight = false;

    return false;
  }
  (async () => {
    // A retry keeps the bubble and checkpoint of its first try.
    const shown = wasShown(next);
    let checkpointId: string | undefined;
    try {
      if (!shown) {
        checkpointId = (await createCheckpoint(entry.sessionId)).id;
      }
    } catch {
      // A checkpoint is a nicety; the send goes ahead without one.
    }
    if (trackedEntry(agentId) !== entry) {
      return;
    }
    if (!shown) {
      userMessage(agentId, entry, next.display_text ?? next.text, {
        images: next.images,
        author: next.author,
        authorUrl: next.author_url,
        checkpointId,
        quote: next.quote,
        sent: next.text,
      });
    }
    try {
      sendAgentMessage(agentId, next.text, next.images, shownAs(next));
    } catch (e) {
      entry.inflight = false;
      warn(`[conversations] queued send to ${agentId} failed: ${String(e)}`);
    }
  })().catch(() => undefined);

  return true;
}
