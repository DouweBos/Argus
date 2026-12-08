/**
 * The block an agent is still writing, read from the runner's `stream_event`
 * lines (Claude Code's `--include-partial-messages`; Codex and ACP emit the
 * same shape). Ephemeral: never folded, stored or replayed beyond the block in
 * flight — the finished `assistant` message replaces it.
 */

import { flushLive } from "@argus/conversation/live";
import type { AgentDraft, AgentDraftEvent } from "@argus/remote-protocol";
import { emitHostEvent } from "@argus/host/bus";
import { loadAppSettings } from "../../appSettings/store";

/** Often enough to read as typing, rare enough not to flood a phone. */
export const DRAFT_BATCH_MS = 50;

interface Entry {
  /** The API message the blocks belong to, from `message_start`. */
  messageId: string | null;
  block: {
    id: string;
    kind: AgentDraft["kind"];
    messageId: string;
    text: string;
  } | null;
  /** Characters of `block.text` already sent. */
  sent: number;
  /** The block's id once the transcript holds it (`pinDraft`). */
  pinned?: string;
  timer?: NodeJS.Timeout;
}

const drafts = new Map<string, Entry>();
let pinnedSink: ((agentId: string, text: string) => void) | null = null;

const DELTA_KINDS: Record<string, AgentDraft["kind"] | undefined> = {
  text_delta: "text",
  thinking_delta: "thinking",
};

interface StreamEventLine {
  type?: string;
  parent_tool_use_id?: string | null;
  api_message_id?: string;
  event?: {
    type?: string;
    index?: number;
    message?: { id?: string };
    content_block?: { type?: string };
    delta?: { type?: string; text?: string; thinking?: string };
  };
}

/** The "Stream agent replies" setting, on unless turned off. */
export function streamsAgentReplies(): boolean {
  return loadAppSettings().stream_agent_replies !== false;
}

/** A partial-message line: drafts only, never the stored transcript. */
export function isStreamEventLine(line: string): boolean {
  return line.startsWith('{"type":"stream_event"');
}

/** Fold one `stream_event` line into the agent's draft. */
export function noteStreamEvent(agentId: string, line: string): void {
  let parsed: StreamEventLine;
  try {
    parsed = JSON.parse(line) as StreamEventLine;
  } catch {
    return;
  }
  const event = parsed.event;
  // A subagent's reply belongs to its tool card, not the transcript's tail.
  if (parsed.type !== "stream_event" || !event || parsed.parent_tool_use_id) {
    return;
  }
  const entry = entryFor(agentId);
  const messageId = parsed.api_message_id ?? entry.messageId ?? "message";
  switch (event.type) {
    case "message_start":
      entry.messageId = event.message?.id ?? null;
      break;
    case "content_block_start": {
      const kind = event.content_block?.type;
      if (kind === "text" || kind === "thinking") {
        startBlock(
          agentId,
          entry,
          `${messageId}:${event.index ?? 0}`,
          kind,
          messageId,
        );
      } else {
        clearDraft(agentId);
      }
      break;
    }
    case "content_block_delta": {
      const delta = event.delta;
      const kind = DELTA_KINDS[delta?.type ?? ""];
      const text = kind === "text" ? delta?.text : delta?.thinking;
      if (!kind || !text) {
        break;
      }
      const id = `${messageId}:${event.index ?? 0}`;
      if (entry.block?.id !== id || entry.block.kind !== kind) {
        startBlock(agentId, entry, id, kind, messageId);
      }
      entry.block!.text += text;
      schedule(agentId, entry);
      break;
    }
    case "content_block_stop":
    case "message_stop":
      clearDraft(agentId);
      break;
  }
}

/**
 * The block is done — its message landed, the turn ended or was cut short.
 * The transcript goes out first, so the draft never blinks out before the
 * message that replaces it.
 */
export function clearDraft(agentId: string): void {
  const entry = drafts.get(agentId);
  if (!entry?.block) {
    return;
  }
  clearTimeout(entry.timer);
  entry.timer = undefined;
  if (isPinned(entry) && entry.block.text.length > entry.sent) {
    pinnedSink?.(agentId, entry.block.text);
  }
  entry.block = null;
  entry.sent = 0;
  entry.pinned = undefined;
  flushLive(agentId);
  emit({ agentId, draft: null });
}

/** The agent is gone: clear what it was writing and forget it. */
export function dropDraft(agentId: string): void {
  clearDraft(agentId);
  drafts.delete(agentId);
}

/** The whole block so far, for a viewer that joins mid-reply. */
export function currentDraft(agentId: string): AgentDraft | null {
  const entry = drafts.get(agentId);
  const block = entry?.block;

  return block && block.text && !isPinned(entry)
    ? { id: block.id, kind: block.kind, offset: 0, text: block.text }
    : null;
}

/**
 * Hand the text block in flight to the transcript, which keeps it in place
 * from here on: its text so far, or null when no text is streaming.
 */
export function pinDraft(
  agentId: string,
): { messageId: string; text: string } | null {
  const entry = drafts.get(agentId);
  const block = entry?.block;
  if (!entry || !block || block.kind !== "text" || !block.text) {
    return null;
  }
  if (isPinned(entry)) {
    return null;
  }
  entry.pinned = block.id;
  entry.sent = block.text.length;

  return { messageId: block.messageId, text: block.text };
}

/** The transcript holds the pinned text now; viewers drop their copy. */
export function hidePinnedDraft(agentId: string): void {
  flushLive(agentId);
  emit({ agentId, draft: null });
}

/** Where a pinned block's text goes as it grows. */
export function setPinnedDraftSink(
  sink: ((agentId: string, text: string) => void) | null,
): void {
  pinnedSink = sink;
}

/** Test-only. */
export function resetDrafts(): void {
  for (const entry of drafts.values()) {
    clearTimeout(entry.timer);
  }
  drafts.clear();
}

function entryFor(agentId: string): Entry {
  let entry = drafts.get(agentId);
  if (!entry) {
    entry = { messageId: null, block: null, sent: 0 };
    drafts.set(agentId, entry);
  }

  return entry;
}

function startBlock(
  agentId: string,
  entry: Entry,
  id: string,
  kind: AgentDraft["kind"],
  messageId: string,
): void {
  if (entry.block?.id === id && entry.block.kind === kind) {
    return;
  }
  if (entry.block) {
    clearDraft(agentId);
  }
  entry.block = { id, kind, messageId, text: "" };
  entry.sent = 0;
}

function schedule(agentId: string, entry: Entry): void {
  if (entry.timer) {
    return;
  }
  entry.timer = setTimeout(() => {
    entry.timer = undefined;
    const block = entry.block;
    if (!block || block.text.length === entry.sent) {
      return;
    }
    if (isPinned(entry)) {
      entry.sent = block.text.length;
      pinnedSink?.(agentId, block.text);

      return;
    }
    const draft: AgentDraft = {
      id: block.id,
      kind: block.kind,
      offset: entry.sent,
      text: block.text.slice(entry.sent),
    };
    entry.sent = block.text.length;
    emit({ agentId, draft });
  }, DRAFT_BATCH_MS);
}

function isPinned(
  entry: Entry | undefined,
): entry is Entry & { block: NonNullable<Entry["block"]> } {
  return Boolean(entry?.block && entry.pinned === entry.block.id);
}

function emit(event: AgentDraftEvent): void {
  emitHostEvent(`agent:draft:${event.agentId}`, event);
}
