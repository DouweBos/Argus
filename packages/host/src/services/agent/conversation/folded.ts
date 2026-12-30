/**
 * The conversations the host is folding, and what changes them: the state the
 * event routing (`./hostDriver`) and viewer requests (`./actions`) share.
 */

import { durableOffset } from "@argus/agent-runner";
import {
  dropLive,
  liveConversation,
  seedLive,
  setLive,
  takeStagedConversation,
} from "@argus/conversation/live";
import {
  deriveTitle,
  emptyConversation,
  withSystemMessage,
  withUserMessage,
} from "@argus/conversation/reducer";
import type {
  AgentConversation,
  ConversationDutyRun,
  ConversationQuote,
  ConversationSettingsChange,
  ImageAttachment,
} from "@argus/conversation/types";
import { IMAGES_ONLY_PROMPT } from "@argus/remote-protocol";
import { appState } from "../../../state";
import { generateChatTitle } from "../../llm/titleGenerator";
import { stampUserMessage } from "../../session/lastMessage";
import { teammateMentionsOf } from "../../teammate/mentions";
import { noteTurnStarted } from "../attribution/attribution";
import { type SavedConversation, saveConversation } from "../chatHistory";
import { runnerCommandFor } from "../runnerCommand";
import { hidePinnedDraft } from "./drafts";
import { pinStreamingReply, unpinReply } from "./pinnedReply";
import {
  forgetSaveStreak,
  noteSaveFailed,
  noteSaveSucceeded,
  SAVE_RETRY_MS,
} from "./saveFailures";
import {
  changeMessage,
  settingsChange,
  type TurnSettings,
} from "./settingsChange";

/**
 * Mid-turn history writes, at most this often. Turn ends, exits and stops
 * write at once.
 */
const SAVE_INTERVAL_MS = 10_000;
export interface Tracked {
  sessionId: string;
  parentAgentId: string | null;
  runnerId?: string;
  /** A message went in and no idle came back yet. */
  inflight: boolean;
  finished?: { durationMs: number; failed: boolean };
  saveTimer?: NodeJS.Timeout;
  titleRequested?: boolean;
  /** Recent plain stderr lines, shown only if the process dies. */
  stderrTail?: string[];
  /** The model and effort the last user turn went out on; a change gets a divider. */
  turnSettings?: TurnSettings;
}

const tracked = new Map<string, Tracked>();
/** Whether the host folds conversations at all (`startHostConversations`). */
let folding = false;

export function setHostFolding(on: boolean): void {
  folding = on;
}

export function trackedEntry(agentId: string): Tracked | undefined {
  return tracked.get(agentId);
}

export function trackedAgentIds(): string[] {
  return [...tracked.keys()];
}

export function untrack(agentId: string): void {
  const entry = tracked.get(agentId);
  clearTimeout(entry?.saveTimer);
  tracked.delete(agentId);
  forgetSaveStreak(agentId);
  unpinReply(agentId);
  dropLive(agentId);
}

export function track(
  agentId: string,
  sessionId: string,
  parentAgentId: string | null,
  runnerId?: string,
): Tracked {
  const existing = tracked.get(agentId);
  if (existing) {
    return existing;
  }
  seedLive(agentId, takeStagedConversation(agentId) ?? emptyConversation());
  const entry: Tracked = {
    sessionId,
    parentAgentId,
    runnerId,
    inflight: appState.agents.get(agentId)?.status === "running",
  };
  tracked.set(agentId, entry);

  return entry;
}

/**
 * Fold an agent from the moment it's registered: a client can send to it
 * before `agent:started`, and that prompt must land in the transcript.
 */
export function trackRegistered(agent: {
  agentId: string;
  sessionId: string;
  parentAgentId: string | null;
  runner: { id: string };
}): void {
  if (folding) {
    track(agent.agentId, agent.sessionId, agent.parentAgentId, agent.runner.id);
  }
}

// --- What viewer requests (`./actions`) change ----------------------

/** Whether the host is folding this agent's conversation. */
export function isFolding(agentId: string): boolean {
  return tracked.has(agentId);
}

/** Apply `fn` to a folded conversation. False when the host isn't folding it. */
export function changeConversation(
  agentId: string,
  fn: (c: AgentConversation) => AgentConversation | null,
): boolean {
  const entry = tracked.get(agentId);
  if (!entry) {
    return false;
  }
  update(agentId, entry, fn);

  return true;
}

/** Record a message the user sent, and title the chat from it if untitled. */
export function recordUserMessage(
  agentId: string,
  text: string,
  options: {
    author?: string;
    authorUrl?: string;
    checkpointId?: string;
    dutyRun?: ConversationDutyRun;
    images?: ImageAttachment[];
    quote?: ConversationQuote;
    /** What goes to the agent, when the bubble shows something else. */
    sent?: string;
  },
): void {
  const entry = tracked.get(agentId);
  if (entry) {
    userMessage(agentId, entry, text, options);
  }
}

/** A message is on its way to the CLI (or isn't any more). */
export function setInflight(agentId: string, inflight: boolean): void {
  const entry = tracked.get(agentId);
  if (entry) {
    entry.inflight = inflight;
  }
}

export function isInflight(agentId: string): boolean {
  return tracked.get(agentId)?.inflight ?? false;
}

/** Start the conversation over from `conversation` — a fork's backfill. */
export function reseedConversation(
  agentId: string,
  conversation: AgentConversation,
): void {
  const entry = tracked.get(agentId);
  if (!entry) {
    return;
  }
  seedLive(agentId, conversation);
  entry.titleRequested = Boolean(conversation.title);
  save(agentId);
}

export function userMessage(
  agentId: string,
  entry: Tracked,
  text: string,
  options: {
    author?: string;
    authorUrl?: string;
    checkpointId?: string;
    dutyRun?: ConversationDutyRun;
    images?: ImageAttachment[];
    quote?: ConversationQuote;
    sent?: string;
  } = {},
): void {
  const { sent, ...rest } = options;
  const command = runnerCommandFor(agentId, sent ?? text);
  markSettingsChange(agentId, entry);
  const pinned = pinStreamingReply(agentId, (fn) => update(agentId, entry, fn));
  const teammates = teammateMentionsOf(text);
  update(agentId, entry, (c) =>
    withUserMessage(c, text, { ...rest, command, teammates }),
  );
  if (pinned) {
    hidePinnedDraft(agentId);
  }
  stampUserMessage(entry.sessionId);
  noteTurnStarted(entry.sessionId, options.checkpointId);
  maybeGenerateTitle(agentId, entry, text);
}

function currentSettings(agentId: string): TurnSettings {
  const agent = appState.agents.get(agentId);

  return { model: agent?.model ?? null, effort: agent?.effort ?? null };
}

/** A divider ahead of a turn whose model or effort differs from the last one's. */
function markSettingsChange(agentId: string, entry: Tracked): void {
  const now = currentSettings(agentId);
  const before = entry.turnSettings;
  entry.turnSettings = now;
  const change = before ? settingsChange(before, now) : null;
  if (change) {
    update(agentId, entry, (c) => withSystemMessage(c, changeMessage(change)));
  }
}

/**
 * The chat moved to another runner under the same agent: mark it, and take
 * the new settings as the baseline so the next turn adds no second divider.
 */
export function recordRunnerSwitch(
  agentId: string,
  runnerId: string,
  change: ConversationSettingsChange | null,
): void {
  const entry = tracked.get(agentId);
  if (!entry) {
    return;
  }
  entry.runnerId = runnerId;
  entry.turnSettings = currentSettings(agentId);
  if (change) {
    update(agentId, entry, (c) => withSystemMessage(c, changeMessage(change)));
    save(agentId);
  }
}

export function maybeGenerateTitle(
  agentId: string,
  entry: Tracked,
  firstMessage: string,
): void {
  if (entry.titleRequested || conversationOf(agentId).title) {
    entry.titleRequested = true;

    return;
  }
  const text = firstMessage.trim();
  // Left untitled so the first message with words names it.
  if (!text || text === IMAGES_ONLY_PROMPT) {
    return;
  }
  entry.titleRequested = true;
  generateChatTitle(text)
    .then((title) => {
      if (
        title &&
        tracked.get(agentId) === entry &&
        !conversationOf(agentId).title
      ) {
        update(agentId, entry, (c) => ({ ...c, title }));
      }
    })
    .catch(() => {
      entry.titleRequested = false;
    });
}

export function conversationOf(agentId: string): AgentConversation {
  return liveConversation(agentId) ?? emptyConversation();
}

export function update(
  agentId: string,
  entry: Tracked,
  fn: (c: AgentConversation) => AgentConversation | null,
): void {
  const current = liveConversation(agentId);
  if (!current) {
    return;
  }
  const next = fn(current);
  if (!next || next === current) {
    return;
  }
  setLive(agentId, next);
  entry.saveTimer ??= setTimeout(() => {
    entry.saveTimer = undefined;
    save(agentId);
  }, SAVE_INTERVAL_MS);
}

/** The live chat as history would store it; null once the agent is untracked. */
export function snapshot(agentId: string): SavedConversation | null {
  const entry = tracked.get(agentId);
  const conv = liveConversation(agentId);
  if (!entry || !conv) {
    return null;
  }
  const session = appState.sessions.get(entry.sessionId);
  const agent = appState.agents.get(agentId);

  return {
    id: crypto.randomUUID(),
    sessionId: conv.sessionId ?? "",
    agentId,
    parentAgentId: entry.parentAgentId ?? undefined,
    argusSessionId: entry.sessionId,
    title: conv.title ?? deriveTitle(conv.messages),
    sessionBranch: session?.branch ?? "",
    sessionDescription: session?.description ?? "",
    model: conv.model,
    runnerId: entry.runnerId,
    permissionMode: agent?.permissionMode ?? undefined,
    effort: agent?.effort ?? undefined,
    totalCost: conv.totalCost,
    totalDuration: conv.totalDuration,
    messageCount: conv.messages.length,
    createdAt: conv.messages[0]?.timestamp ?? Date.now(),
    endedAt: Date.now(),
    messages: conv.messages,
  };
}

/** Upserts by the CLI session id, so repeat saves overwrite one record. */
export function save(agentId: string): void {
  const entry = tracked.get(agentId);
  if (!entry) {
    return;
  }
  clearTimeout(entry.saveTimer);
  entry.saveTimer = undefined;
  const session = appState.sessions.get(entry.sessionId);
  const conv = snapshot(agentId);
  if (!conv?.sessionId || conv.messages.length === 0 || !session) {
    return;
  }
  try {
    saveConversation(session.repo_root, {
      ...conv,
      agentdOffset: durableOffset(agentId) ?? undefined,
    });
    noteSaveSucceeded(agentId);
  } catch (e) {
    noteSaveFailed(agentId, conv.messages.length, e);
    // Retried with or without new messages, so a quiet chat still gets saved.
    entry.saveTimer = setTimeout(() => {
      entry.saveTimer = undefined;
      save(agentId);
    }, SAVE_RETRY_MS);
    entry.saveTimer.unref?.();
  }
}
