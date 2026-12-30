/**
 * Chat history persistence service.
 *
 * Saves and loads agent conversations to disk. Stored per project (repo root)
 * wherever `configureChatHistory` says (Argus: `~/.argus/projects/{key}/.argus-chat-history/`).
 *
 * Each conversation is a folder `{id}/` of parts (`./chatParts`), its images
 * in a shared `blobs/` folder (`./chatBlobs`). A lightweight `index.json`
 * stores summaries for fast listing without reading any chat. Chats saved as
 * one `{id}.json` are converted the first time they're loaded or saved.
 */

import type {
  ChatHistoryEntry,
  SavedConversation,
  StoredConversation,
} from "./chatHistoryTypes";
import { warn } from "@argus/host-kit";
import fs from "node:fs";
import path from "node:path";
import { writeFileAtomic } from "./chatFiles";
import {
  convertLegacyChat,
  dropLegacyIfCovered,
  legacyPath,
} from "./chatLegacy";
import { hasChatFolder, readChat, removeChats, writeChat } from "./chatParts";
import { UNTITLED_CONVERSATION } from "./reducer";

const INDEX_FILENAME = "index.json";
const SCHEMA_VERSION = 1;
const MAX_ENTRIES = 100;

export type {
  ChatHistoryEntry,
  SavedConversation,
  StoredConversation,
} from "./chatHistoryTypes";

interface IndexFile {
  version: number;
  entries: ChatHistoryEntry[];
}

/** Where an embedder keeps each project's history, and whether it saves at all. */
export interface ChatHistoryOptions {
  dir: (repoRoot: string) => string;
  enabled: () => boolean;
}

let options: ChatHistoryOptions | null = null;

export function configureChatHistory(next: ChatHistoryOptions): void {
  options = next;
}

function configured(): ChatHistoryOptions {
  if (!options) {
    throw new Error("chat history is not configured");
  }

  return options;
}

/** The project's history folder, whose `blobs/` holds every image its chats show. */
export function historyDir(repoRoot: string): string {
  // Per project, not per purpose — automations must not get a second history.
  return configured().dir(repoRoot);
}

function indexPath(repoRoot: string): string {
  return path.join(historyDir(repoRoot), INDEX_FILENAME);
}

/**
 * Load the history index. Returns entries sorted newest-first.
 * Returns an empty array if the file is missing or invalid.
 */
export function loadHistoryIndex(repoRoot: string): ChatHistoryEntry[] {
  let raw: string;
  try {
    raw = fs.readFileSync(indexPath(repoRoot), "utf8");
  } catch {
    return [];
  }

  try {
    const file = JSON.parse(raw) as IndexFile;
    if (file.version !== SCHEMA_VERSION) {
      return [];
    }

    return (file.entries ?? []).sort((a, b) => b.endedAt - a.endedAt);
  } catch {
    return [];
  }
}

function saveIndex(repoRoot: string, entries: ChatHistoryEntry[]): void {
  const file: IndexFile = { version: SCHEMA_VERSION, entries };
  const dir = historyDir(repoRoot);
  try {
    fs.mkdirSync(dir, { recursive: true });
    writeFileAtomic(indexPath(repoRoot), JSON.stringify(file, null, 2));
  } catch (e) {
    warn("Failed to write chat history index:", e);
  }
}

/** Whether finished chats join project history; the `save_chat_history` app setting, on by default. */
export function chatHistoryEnabled(): boolean {
  return configured().enabled();
}

/**
 * Save a conversation to disk, unless {@link chatHistoryEnabled} is off. Upserts by sessionId — if a conversation with
 * the same sessionId already exists, its parts are updated and the index
 * entry is updated in place (preserving the original id and createdAt). This
 * lets callers save incrementally during an ongoing chat without creating
 * duplicates. Throws when the chat couldn't be written.
 */
export function saveConversation(
  repoRoot: string,
  conversation: StoredConversation,
): void {
  if (!chatHistoryEnabled()) {
    return;
  }

  const entries = loadHistoryIndex(repoRoot);

  // Upsert by sessionId — if an entry with the same sessionId already exists,
  // reuse its id and createdAt so the on-disk file stays stable.
  const existingIdx = conversation.sessionId
    ? entries.findIndex((e) => e.sessionId === conversation.sessionId)
    : -1;
  if (existingIdx >= 0) {
    const existing = entries[existingIdx];
    conversation = {
      ...conversation,
      id: existing.id,
      createdAt: existing.createdAt,
      // A resume whose replay has no user turn mustn't unname the chat.
      title:
        conversation.title === UNTITLED_CONVERSATION
          ? existing.title
          : conversation.title,
    };
    entries.splice(existingIdx, 1);
  }

  const dir = historyDir(repoRoot);
  writeChat(dir, conversation);
  dropLegacyIfCovered(dir, conversation.id, conversation.messages);

  // Build the index entry (strip messages)
  const entry: ChatHistoryEntry = {
    id: conversation.id,
    sessionId: conversation.sessionId,
    agentId: conversation.agentId,
    parentAgentId: conversation.parentAgentId,
    argusSessionId: conversation.argusSessionId,
    title: conversation.title,
    sessionBranch: conversation.sessionBranch,
    sessionDescription: conversation.sessionDescription,
    model: conversation.model,
    runnerId: conversation.runnerId,
    permissionMode: conversation.permissionMode,
    effort: conversation.effort,
    totalCost: conversation.totalCost,
    totalDuration: conversation.totalDuration,
    importedFrom: conversation.importedFrom,
    messageCount: conversation.messageCount,
    createdAt: conversation.createdAt,
    endedAt: conversation.endedAt,
  };

  entries.unshift(entry);

  // Enforce retention cap — drop oldest entries and their conversation files.
  if (entries.length > MAX_ENTRIES) {
    removeChats(
      dir,
      entries.splice(MAX_ENTRIES).map((e) => e.id),
    );
  }

  saveIndex(repoRoot, entries);
}

/**
 * Merge chats read in from another app. Argus's own chats are never evicted
 * for them: imports only fill what the retention cap leaves free.
 */
export function importConversations(
  repoRoot: string,
  conversations: SavedConversation[],
): number {
  if (conversations.length === 0) {
    return 0;
  }
  const incoming = new Map(conversations.map((c) => [c.sessionId, c]));
  const entries = loadHistoryIndex(repoRoot).filter(
    (e) => !e.importedFrom || !incoming.has(e.sessionId),
  );
  const own = entries.filter((e) => !e.importedFrom);
  const imported = [
    ...entries.filter((e) => e.importedFrom),
    ...conversations.map(({ messages: _messages, ...entry }) => entry),
  ]
    .sort((a, b) => b.endedAt - a.endedAt)
    .slice(0, Math.max(0, MAX_ENTRIES - own.length));
  const kept = new Set(imported.map((e) => e.id));
  const dir = historyDir(repoRoot);
  let written = 0;
  try {
    fs.mkdirSync(dir, { recursive: true });
    for (const conversation of conversations) {
      if (kept.has(conversation.id)) {
        writeChat(dir, conversation);
        dropLegacyIfCovered(dir, conversation.id, conversation.messages);
        written += 1;
      }
    }
  } catch (e) {
    warn("Failed to write imported chat history:", e);

    return written;
  }
  removeChats(
    dir,
    entries.filter((e) => e.importedFrom && !kept.has(e.id)).map((e) => e.id),
  );
  saveIndex(
    repoRoot,
    [...own, ...imported].sort((a, b) => b.endedAt - a.endedAt),
  );

  return written;
}

/**
 * Load a single saved conversation by its history ID.
 * Returns null if the file is missing or invalid.
 */
export function loadConversation(
  repoRoot: string,
  historyId: string,
): SavedConversation | null {
  const stored = loadStoredConversation(repoRoot, historyId);
  if (!stored) {
    return null;
  }
  const { agentdOffset: _offset, ...saved } = stored;

  return saved;
}

/** Images come back as refs; `images: false` leaves the stored blob names. Saving either keeps them. */
export function loadStoredConversation(
  repoRoot: string,
  historyId: string,
  read: { images?: boolean } = {},
): StoredConversation | null {
  return readStored(historyDir(repoRoot), historyId, read.images !== false);
}

/** A chat in parts, converting an old single file first. */
function readStored(
  dir: string,
  historyId: string,
  images: boolean,
): StoredConversation | null {
  if (
    historyId.includes("/") ||
    historyId.includes("\\") ||
    historyId.startsWith(".")
  ) {
    return null;
  }
  if (hasChatFolder(dir, historyId)) {
    const stored = readChat(dir, historyId, { images });
    if (stored) {
      // A crash between writing the parts and removing the old file.
      dropLegacyIfCovered(dir, historyId, stored.messages);

      return stored;
    }
  }
  if (!fs.existsSync(legacyPath(dir, historyId))) {
    return null;
  }

  return convertLegacyChat(dir, historyId)
    ? readChat(dir, historyId, { images })
    : null;
}

export interface ChatHistoryMessageMatch {
  /** Index of the match start within `snippet`. */
  matchStart: number;
  /** Index of the match end (exclusive) within `snippet`. */
  matchEnd: number;
  /** Position of the message in the conversation. */
  messageIndex: number;
  role: "assistant" | "system" | "user";
  /** A short excerpt of the message text around the first match. */
  snippet: string;
}

export interface ChatHistorySearchResult {
  entry: ChatHistoryEntry;
  /** Matches inside message text blocks (capped per entry). */
  messageMatches: ChatHistoryMessageMatch[];
  /** True when the query matches title / branch / model / description. */
  metaMatch: boolean;
}

interface MessageLike {
  role?: unknown;
  textBlocks?: unknown;
}

const SNIPPET_WINDOW = 60;
const MAX_MATCHES_PER_ENTRY = 3;

function buildSnippet(
  text: string,
  matchStart: number,
  matchEnd: number,
): { matchEnd: number; matchStart: number; snippet: string } {
  const start = Math.max(0, matchStart - SNIPPET_WINDOW);
  const end = Math.min(text.length, matchEnd + SNIPPET_WINDOW);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < text.length ? "…" : "";
  const body = text.slice(start, end).replace(/\s+/g, " ").trim();
  const rawSnippet = prefix + body + suffix;
  const lowered = rawSnippet.toLowerCase();
  const needle = text.slice(matchStart, matchEnd).toLowerCase();
  const pos = lowered.indexOf(needle);

  if (pos < 0) {
    return { matchEnd: 0, matchStart: 0, snippet: rawSnippet };
  }

  return {
    matchEnd: pos + needle.length,
    matchStart: pos,
    snippet: rawSnippet,
  };
}

/**
 * Search saved conversations for `query`. Matches against entry metadata
 * (title, branch, model, description) and message text blocks. Returns
 * newest-first, with up to a few snippets per entry.
 */
export function searchChatHistory(
  repoRoot: string,
  query: string,
): ChatHistorySearchResult[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    return [];
  }

  const entries = loadHistoryIndex(repoRoot);
  const results: ChatHistorySearchResult[] = [];

  for (const entry of entries) {
    const title = entry.title?.toLowerCase() ?? "";
    const branch = entry.sessionBranch?.toLowerCase() ?? "";
    // Only match on fields that are rendered on the row. `entry.model` would
    // match every entry for "claude"; `sessionDescription` isn't shown, so
    // a hit there looks like a phantom result.
    const metaMatch = title.includes(q) || branch.includes(q);

    const messageMatches: ChatHistoryMessageMatch[] = [];

    const saved = readStored(historyDir(repoRoot), entry.id, false);
    if (!saved) {
      if (metaMatch) {
        results.push({ entry, messageMatches, metaMatch: true });
      }
      continue;
    }

    const messages = saved.messages as MessageLike[];
    for (let i = 0; i < messages.length; i++) {
      if (messageMatches.length >= MAX_MATCHES_PER_ENTRY) {
        break;
      }
      const msg = messages[i];
      const blocks = Array.isArray(msg.textBlocks)
        ? (msg.textBlocks as unknown[])
        : [];
      const role =
        msg.role === "assistant" || msg.role === "user" || msg.role === "system"
          ? msg.role
          : "user";

      for (const block of blocks) {
        if (messageMatches.length >= MAX_MATCHES_PER_ENTRY) {
          break;
        }
        if (typeof block !== "string") {
          continue;
        }
        const lower = block.toLowerCase();
        const idx = lower.indexOf(q);
        if (idx < 0) {
          continue;
        }
        const snippet = buildSnippet(block, idx, idx + q.length);
        messageMatches.push({
          matchEnd: snippet.matchEnd,
          matchStart: snippet.matchStart,
          messageIndex: i,
          role,
          snippet: snippet.snippet,
        });
      }
    }

    if (metaMatch || messageMatches.length > 0) {
      results.push({ entry, messageMatches, metaMatch });
    }
  }

  return results;
}

/**
 * Delete a history entry — removes both the conversation file and the
 * index entry.
 */
export function deleteHistoryEntry(repoRoot: string, historyId: string): void {
  removeChats(historyDir(repoRoot), [historyId]);

  // Remove from index
  const entries = loadHistoryIndex(repoRoot);
  const filtered = entries.filter((e) => e.id !== historyId);
  if (filtered.length !== entries.length) {
    saveIndex(repoRoot, filtered);
  }
}

/** Drop imported chats by history id; Argus's own history is never touched. */
export function removeImportedEntries(
  repoRoot: string,
  historyIds: Iterable<string>,
): number {
  const ids = new Set(historyIds);
  const entries = loadHistoryIndex(repoRoot);
  const gone = entries.filter((e) => e.importedFrom && ids.has(e.id));
  if (gone.length === 0) {
    return 0;
  }
  removeChats(
    historyDir(repoRoot),
    gone.map((e) => e.id),
  );
  saveIndex(
    repoRoot,
    entries.filter((e) => !gone.includes(e)),
  );

  return gone.length;
}

/**
 * Load a saved conversation by its runner session id (the id a resume spawn
 * passes to `--resume`). Returns null when nothing was saved for it.
 */
export function loadConversationByRunnerSession(
  repoRoot: string,
  runnerSessionId: string,
): SavedConversation | null {
  const entry = loadHistoryIndex(repoRoot).find(
    (e) => e.sessionId === runnerSessionId,
  );

  return entry ? loadConversation(repoRoot, entry.id) : null;
}
