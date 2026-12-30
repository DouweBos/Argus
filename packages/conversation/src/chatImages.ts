/**
 * A project's chat images by sha256: the refs messages carry in memory and on
 * the wire, the bytes behind them, and the inline data a runner or an export
 * still needs.
 */

import type { ChatImageChunk } from "@argus/remote-protocol";
import fs from "node:fs";
import { findBlob, refImages, resolveImages } from "./chatBlobs";
import { chatHistoryEnabled, historyDir } from "./chatHistory";

/** Fits one gateway frame as base64 with room to spare. */
export const CHAT_IMAGE_CHUNK = 4 * 1024 * 1024;

/** The message with its images stored and kept as refs; unchanged while chat history is off. */
export function storeMessageImages<T>(repoRoot: string, message: T): T {
  if (!chatHistoryEnabled()) {
    return message;
  }

  return refImages(historyDir(repoRoot), message) as T;
}

/** The message with every image's bytes inline again. */
export function resolveMessageImages<T>(repoRoot: string, message: T): T {
  return resolveImages(historyDir(repoRoot), message) as T;
}

/**
 * Up to `CHAT_IMAGE_CHUNK` bytes of a stored image from `offset`. Null for a
 * malformed sha256 or one this project's store doesn't hold: the sha alone
 * names the file, so nothing outside `blobs/` can be reached.
 */
export function readChatImage(
  repoRoot: string,
  sha256: string,
  offset = 0,
): ChatImageChunk | null {
  const found = findBlob(historyDir(repoRoot), sha256);
  if (!found) {
    return null;
  }
  const fd = fs.openSync(found.file, "r");
  try {
    const { size } = fs.fstatSync(fd);
    const start = Math.min(offset, size);
    const length = Math.min(CHAT_IMAGE_CHUNK, size - start);
    const buf = Buffer.alloc(length);
    fs.readSync(fd, buf, 0, length, start);

    return {
      data: buf.toString("base64"),
      media_type: found.mediaType,
      bytes: size,
      offset: start,
    };
  } finally {
    fs.closeSync(fd);
  }
}
