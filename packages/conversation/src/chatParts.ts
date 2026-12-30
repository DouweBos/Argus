/**
 * A saved chat on disk: a folder `{id}/` with a small `manifest.json` and
 * numbered JSONL parts of about {@link PART_MAX_MESSAGES} messages or
 * {@link PART_MAX_BYTES}, whichever comes first. A part closes only once its
 * messages are finished, and a closed part never changes, so a save rewrites
 * the open part and the manifest. Every file is new or renamed into place;
 * the manifest is the commit, so a crash leaves the last save whole.
 */

import type { ChatHistoryEntry, StoredConversation } from "./chatHistoryTypes";
import fs from "node:fs";
import path from "node:path";
import {
  externalizeImages,
  restoreImages,
  sweepBlobs,
  BLOBS_DIR,
} from "./chatBlobs";
import { readLines, writeFileAtomic, writeLinesAtomic } from "./chatFiles";

export const PART_MAX_MESSAGES = 500;
export const PART_MAX_BYTES = 20 * 1024 * 1024;
/** A message that never settles (a dead background task) mustn't keep the open part growing for ever. */
const HARD_CAP = 4;
const MANIFEST = "manifest.json";
const MANIFEST_VERSION = 2;

export interface ChatPart {
  file: string;
  count: number;
  bytes: number;
  closed: boolean;
  firstId: string;
  lastId: string;
  /** Blob names its messages use. */
  blobs: string[];
}

export interface ChatManifest {
  version: number;
  entry: ChatHistoryEntry;
  agentdOffset?: number;
  /** Bumped on every part written, so a new file never takes an old one's name. */
  rev: number;
  parts: ChatPart[];
}

interface Line {
  text: string;
  bytes: number;
  blobs: string[];
  /** {@link sweeps} when made: a sweep since may have taken its blobs. */
  sweep: number;
}

let sweeps = 0;

/** Each message's stored line, kept while it sits in the open part. */
const lineCache = new WeakMap<object, Line>();
/** The message objects each closed part was written from, per chat folder: a changed one means a late edit. */
const closedRefs = new Map<string, Map<string, unknown[]>>();

export function chatDir(historyDir: string, id: string): string {
  return path.join(historyDir, id);
}

function manifestPath(dir: string): string {
  return path.join(dir, MANIFEST);
}

export function hasChatFolder(historyDir: string, id: string): boolean {
  return fs.existsSync(manifestPath(chatDir(historyDir, id)));
}

export function readManifest(dir: string): ChatManifest | null {
  try {
    const m = JSON.parse(
      fs.readFileSync(manifestPath(dir), "utf8"),
    ) as ChatManifest;

    return m.version === MANIFEST_VERSION && Array.isArray(m.parts) ? m : null;
  } catch {
    return null;
  }
}

function idOf(m: unknown): string {
  const id = (m as { id?: unknown } | undefined)?.id;

  return typeof id === "string" ? id : "";
}

function lineFor(historyDir: string, message: unknown): Line {
  const key = typeof message === "object" && message !== null ? message : null;
  const cached = key ? lineCache.get(key) : undefined;
  if (cached && (cached.blobs.length === 0 || cached.sweep === sweeps)) {
    return cached;
  }
  const stored = externalizeImages(historyDir, message);
  const text = JSON.stringify(stored.message);
  const line = {
    text,
    bytes: Buffer.byteLength(text) + 1,
    blobs: stored.blobs,
    sweep: sweeps,
  };
  if (key) {
    lineCache.set(key, line);
  }

  return line;
}

interface CallLike {
  pendingPermission?: boolean;
  result?: unknown;
  background?: { status?: string };
  children?: { kind?: string; toolCall?: CallLike }[];
}

function callSettled(call: CallLike, turnOver: boolean): boolean {
  if (call.pendingPermission || call.background?.status === "running") {
    return false;
  }
  if (!turnOver && call.result === undefined) {
    return false;
  }

  return (call.children ?? []).every(
    (c) =>
      c.kind !== "tool_use" || !c.toolCall || callSettled(c.toolCall, turnOver),
  );
}

/**
 * Nothing more will arrive for it: no prompt waiting, no background task
 * running, and — in the turn still going — every tool call has its result.
 */
export function messageFinished(message: unknown, turnOver: boolean): boolean {
  const calls = (message as { toolCalls?: CallLike[] } | undefined)?.toolCalls;

  return (Array.isArray(calls) ? calls : []).every((c) =>
    callSettled(c, turnOver),
  );
}

function partName(index: number, rev: number): string {
  return `part-${String(index).padStart(4, "0")}-${rev.toString(36)}.jsonl`;
}

function writePart(
  dir: string,
  index: number,
  rev: number,
  messages: unknown[],
  lines: Line[],
  closed: boolean,
): ChatPart {
  const file = partName(index, rev);
  writeLinesAtomic(
    path.join(dir, file),
    lines.map((l) => l.text),
  );

  return {
    file,
    count: messages.length,
    bytes: lines.reduce((n, l) => n + l.bytes, 0),
    closed,
    firstId: idOf(messages[0]),
    lastId: idOf(messages[messages.length - 1]),
    blobs: [...new Set(lines.flatMap((l) => l.blobs))],
  };
}

function entryOf(conv: StoredConversation): ChatHistoryEntry {
  const { messages: _m, agentdOffset: _o, pinned: _p, ...entry } = conv;

  return entry;
}

/**
 * Write a chat's new state. Closed parts whose messages are unchanged stay
 * as they are; the rest is split again and written as new files.
 */
export function writeChat(
  historyDir: string,
  conv: StoredConversation,
): ChatManifest {
  const dir = chatDir(historyDir, conv.id);
  fs.mkdirSync(dir, { recursive: true });
  const old = readManifest(dir);
  const messages = conv.messages;
  let refs = closedRefs.get(dir);
  if (!refs) {
    refs = new Map();
    closedRefs.set(dir, refs);
  }
  const nextRefs = new Map<string, unknown[]>();
  const parts: ChatPart[] = [];
  let rev = old?.rev ?? 0;
  let cursor = 0;

  for (const part of old?.parts ?? []) {
    const end = cursor + part.count;
    if (
      !part.closed ||
      end >= messages.length ||
      idOf(messages[cursor]) !== part.firstId ||
      idOf(messages[end - 1]) !== part.lastId
    ) {
      break;
    }
    const slice = messages.slice(cursor, end);
    const seen = refs.get(part.file);
    if (seen && seen.some((m, i) => m !== slice[i])) {
      // A closed message changed after all: writing the part again beats losing the edit.
      rev += 1;
      const rewritten = writePart(
        dir,
        parts.length,
        rev,
        slice,
        slice.map((m) => lineFor(historyDir, m)),
        true,
      );
      parts.push(rewritten);
      nextRefs.set(rewritten.file, slice);
    } else {
      parts.push(part);
      nextRefs.set(part.file, slice);
    }
    cursor = end;
  }

  let lastUser = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if ((messages[i] as { role?: unknown }).role === "user") {
      lastUser = i;
      break;
    }
  }

  let start = cursor;
  let lines: Line[] = [];
  let bytes = 0;
  let finished = true;
  for (let i = cursor; i < messages.length; i++) {
    const line = lineFor(historyDir, messages[i]);
    lines.push(line);
    bytes += line.bytes;
    finished &&= messageFinished(messages[i], i < lastUser);
    const full = lines.length >= PART_MAX_MESSAGES || bytes >= PART_MAX_BYTES;
    const overCap =
      lines.length >= PART_MAX_MESSAGES * HARD_CAP ||
      bytes >= PART_MAX_BYTES * HARD_CAP;
    // The last message may still be streaming, so it always stays open.
    if (i < messages.length - 1 && full && (finished || overCap)) {
      const slice = messages.slice(start, i + 1);
      rev += 1;
      const part = writePart(dir, parts.length, rev, slice, lines, true);
      parts.push(part);
      nextRefs.set(part.file, slice);
      for (const m of slice) {
        if (typeof m === "object" && m !== null) {
          lineCache.delete(m);
        }
      }
      start = i + 1;
      lines = [];
      bytes = 0;
      finished = true;
    }
  }
  if (lines.length > 0) {
    rev += 1;
    parts.push(
      writePart(dir, parts.length, rev, messages.slice(start), lines, false),
    );
  }

  const manifest: ChatManifest = {
    version: MANIFEST_VERSION,
    entry: entryOf(conv),
    agentdOffset: conv.agentdOffset,
    rev,
    parts,
  };
  writeFileAtomic(manifestPath(dir), JSON.stringify(manifest));
  closedRefs.set(dir, nextRefs);

  const keep = new Set([MANIFEST, ...parts.map((p) => p.file)]);
  for (const name of fs.readdirSync(dir)) {
    if (!keep.has(name)) {
      fs.rmSync(path.join(dir, name), { force: true, recursive: true });
    }
  }

  return manifest;
}

/** The chat's messages, images put back unless `images` is false. Null when missing or damaged. */
export function readChat(
  historyDir: string,
  id: string,
  options: { images?: boolean } = {},
): StoredConversation | null {
  const dir = chatDir(historyDir, id);
  const manifest = readManifest(dir);
  if (!manifest) {
    return null;
  }
  const messages: unknown[] = [];
  try {
    for (const part of manifest.parts) {
      for (const line of readLines(path.join(dir, part.file))) {
        const message: unknown = JSON.parse(line);
        messages.push(
          options.images === false
            ? message
            : restoreImages(historyDir, message),
        );
      }
    }
  } catch {
    return null;
  }

  return {
    ...manifest.entry,
    id,
    agentdOffset: manifest.agentdOffset,
    messages,
  };
}

/** Every blob the chats in `historyDir` use, except those of `except`. */
function blobsInUse(historyDir: string, except: Set<string>): Set<string> {
  const inUse = new Set<string>();
  let names: string[];
  try {
    names = fs.readdirSync(historyDir);
  } catch {
    return inUse;
  }
  for (const name of names) {
    if (name === BLOBS_DIR || except.has(name)) {
      continue;
    }
    const manifest = readManifest(path.join(historyDir, name));
    for (const part of manifest?.parts ?? []) {
      for (const blob of part.blobs) {
        inUse.add(blob);
      }
    }
  }

  return inUse;
}

/** Remove chats' folders and old single files, and the blobs no other chat uses. */
export function removeChats(historyDir: string, ids: Iterable<string>): void {
  const gone = new Set(ids);
  if (gone.size === 0) {
    return;
  }
  const candidates = new Set<string>();
  for (const id of gone) {
    const dir = chatDir(historyDir, id);
    for (const part of readManifest(dir)?.parts ?? []) {
      for (const blob of part.blobs) {
        candidates.add(blob);
      }
    }
    fs.rmSync(dir, { force: true, recursive: true });
    fs.rmSync(path.join(historyDir, `${id}.json`), { force: true });
    closedRefs.delete(dir);
  }
  if (candidates.size > 0) {
    sweeps += 1;
    sweepBlobs(historyDir, candidates, blobsInUse(historyDir, gone));
  }
}
