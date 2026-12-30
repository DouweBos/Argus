/**
 * Chats saved before parts were one `{id}.json`. One can be bigger than a
 * JavaScript string can hold, so it's read in chunks: each message is parsed
 * on its own, and the file is never one string.
 */

import type { StoredConversation } from "./chatHistoryTypes";
import { error } from "@argus/host-kit";
import fs from "node:fs";
import path from "node:path";
import { externalizeImages } from "./chatBlobs";
import { readChat, writeChat } from "./chatParts";

const CHUNK_BYTES = 8 * 1024 * 1024;
const QUOTE = 0x22;
const BACKSLASH = 0x5c;

export function legacyPath(historyDir: string, id: string): string {
  return path.join(historyDir, `${id}.json`);
}

/**
 * Read a saved chat object, handing each element of its top-level
 * `messages` to `onMessage` as it's parsed. Returns the other fields.
 */
export function readLegacyChat(
  file: string,
  onMessage: (message: unknown) => void,
): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  let depth = 0;
  let inString = false;
  let escaped = false;
  /** What's being gathered: a top-level `"key":value`, or one message. */
  let unit: "member" | "message" | null = null;
  let pieces: Buffer[] = [];
  let segStart = 0;
  let key: string | null = null;
  /** The key of the member being read is `messages`, and its array is open. */
  let inMessages = false;
  let awaitingMessages = false;

  const take = (chunk: Buffer, end: number): string => {
    pieces.push(chunk.subarray(segStart, end));
    const text = Buffer.concat(pieces).toString("utf8");
    pieces = [];

    return text;
  };
  const begin = (kind: "member" | "message", at: number) => {
    unit = kind;
    pieces = [];
    segStart = at;
  };
  const endMember = (chunk: Buffer, at: number) => {
    if (unit === "member") {
      const text = take(chunk, at).trim();
      if (text) {
        Object.assign(fields, JSON.parse(`{${text}}`) as object);
      }
    }
    unit = null;
    key = null;
  };
  const endMessage = (chunk: Buffer, at: number) => {
    const text = take(chunk, at).trim();
    if (text) {
      onMessage(JSON.parse(text));
    }
    unit = null;
  };

  const fd = fs.openSync(file, "r");
  try {
    const buf = Buffer.allocUnsafe(CHUNK_BYTES);
    for (;;) {
      const n = fs.readSync(fd, buf, 0, CHUNK_BYTES, null);
      if (n === 0) {
        break;
      }
      // Pieces outlive the read buffer, so each chunk gets its own copy.
      const chunk = Buffer.from(buf.subarray(0, n));
      segStart = 0;
      let nextBackslash = -1;
      let i = 0;
      while (i < n) {
        if (inString) {
          if (escaped) {
            escaped = false;
            i += 1;
            continue;
          }
          if (nextBackslash < i) {
            const at = chunk.indexOf(BACKSLASH, i);
            nextBackslash = at === -1 ? n : at;
          }
          const quote = chunk.indexOf(QUOTE, i);
          const q = quote === -1 ? n : quote;
          if (nextBackslash < q) {
            escaped = true;
            i = nextBackslash + 1;
          } else if (q < n) {
            inString = false;
            i = q + 1;
          } else {
            i = n;
          }
          continue;
        }
        const b = chunk[i];
        if (b === QUOTE) {
          inString = true;
        } else if (b === 0x7b || b === 0x5b) {
          depth += 1;
          if (depth === 1) {
            begin("member", i + 1);
          } else if (depth === 2 && b === 0x5b && awaitingMessages) {
            awaitingMessages = false;
            inMessages = true;
            begin("message", i + 1);
          }
        } else if (b === 0x7d || b === 0x5d) {
          if (depth === 2 && inMessages) {
            endMessage(chunk, i);
            inMessages = false;
          } else if (depth === 1) {
            endMember(chunk, i);
          }
          depth -= 1;
        } else if (b === 0x2c) {
          if (depth === 1) {
            endMember(chunk, i);
            begin("member", i + 1);
          } else if (depth === 2 && inMessages) {
            endMessage(chunk, i);
            begin("message", i + 1);
          }
        } else if (
          b === 0x3a &&
          depth === 1 &&
          unit === "member" &&
          key === null
        ) {
          key = JSON.parse(take(chunk, i).trim()) as string;
          if (key === "messages") {
            unit = null;
            awaitingMessages = true;
          } else {
            // The key goes back in, so the member parses whole.
            pieces = [Buffer.from(`${JSON.stringify(key)}`)];
            segStart = i;
          }
        }
        i += 1;
      }
      if (unit) {
        pieces.push(chunk.subarray(segStart, n));
      }
    }
  } finally {
    fs.closeSync(fd);
  }
  if (depth !== 0 || inString) {
    throw new Error("saved chat ends early");
  }

  return fields;
}

function sameMessages(a: unknown[], b: unknown[]): boolean {
  const id = (m: unknown) => (m as { id?: unknown }).id;

  return a.length === b.length && a.every((m, i) => id(m) === id(b[i]));
}

/**
 * Move a `{id}.json` chat into parts. The old file goes only once the new
 * layout has been written and read back; any failure leaves it in place.
 */
export function convertLegacyChat(historyDir: string, id: string): boolean {
  const file = legacyPath(historyDir, id);
  if (!fs.existsSync(file)) {
    return false;
  }
  try {
    const messages: unknown[] = [];
    const fields = readLegacyChat(file, (m) => {
      messages.push(externalizeImages(historyDir, m).message);
    });
    const conv = { ...fields, id, messages } as StoredConversation;
    writeChat(historyDir, conv);
    const back = readChat(historyDir, id, { images: false });
    if (!back || !sameMessages(back.messages, messages)) {
      error(
        `[chat-history] converted chat didn't read back; kept the old file`,
      );

      return false;
    }
    fs.rmSync(file, { force: true });

    return true;
  } catch (e) {
    error(`[chat-history] couldn't convert a saved chat: ${String(e)}`);

    return false;
  }
}

/** Drop the old single file once the new layout holds the same messages. */
export function dropLegacyIfCovered(
  historyDir: string,
  id: string,
  messages: unknown[],
): void {
  const file = legacyPath(historyDir, id);
  if (!fs.existsSync(file)) {
    return;
  }
  const back = readChat(historyDir, id, { images: false });
  if (back && sameMessages(back.messages, messages)) {
    fs.rmSync(file, { force: true });
  }
}
