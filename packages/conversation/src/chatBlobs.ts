/**
 * Images in saved chats live in `blobs/` beside the history, one file per
 * image named by its sha256 and type, written once and shared by every chat
 * that shows it. A saved message keeps `blob` where the base64 `data` was;
 * loading puts the data back, so callers see the shape they always did.
 */

import { warn } from "@argus/host-kit";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { writeFileAtomic } from "./chatFiles";

export const BLOBS_DIR = "blobs";

const EXTENSIONS: Record<string, string> = {
  "image/gif": "gif",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

type Json = Record<string, unknown>;

function isObject(v: unknown): v is Json {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function blobsDir(historyDir: string): string {
  return path.join(historyDir, BLOBS_DIR);
}

/** Stores the image and returns its blob name; null when the data isn't plain base64 that round-trips. */
function putBlob(
  historyDir: string,
  data: string,
  mediaType: unknown,
): string | null {
  if (data.length === 0) {
    return null;
  }
  const bytes = Buffer.from(data, "base64");
  if (bytes.toString("base64") !== data) {
    return null;
  }
  const sha = crypto.createHash("sha256").update(bytes).digest("hex");
  const ext =
    (typeof mediaType === "string" && EXTENSIONS[mediaType.toLowerCase()]) ||
    "bin";
  const name = `${sha}.${ext}`;
  const file = path.join(blobsDir(historyDir), name);
  if (!fs.existsSync(file)) {
    fs.mkdirSync(blobsDir(historyDir), { recursive: true });
    writeFileAtomic(file, bytes);
  }

  return name;
}

function readBlob(historyDir: string, name: string): string {
  try {
    return fs
      .readFileSync(path.join(blobsDir(historyDir), name))
      .toString("base64");
  } catch {
    warn(`[chat-history] missing image blob ${name}`);

    return "";
  }
}

/** Swaps an image's data for a blob and back, copying only what changes. */
interface ImageCodec {
  /** `{ data, media_type }` → `{ blob, media_type }`, or back. Unchanged → same object. */
  image: (img: Json) => Json;
}

function storeCodec(historyDir: string, blobs: Set<string>): ImageCodec {
  return {
    image: (img) => {
      if (typeof img.data !== "string") {
        // Loaded without its images: the reference stays, and still counts.
        if (typeof img.blob === "string") {
          blobs.add(img.blob);
        }

        return img;
      }
      const name = putBlob(historyDir, img.data, img.media_type);
      if (!name) {
        return img;
      }
      blobs.add(name);
      const { data: _data, ...rest } = img;

      return { ...rest, blob: name };
    },
  };
}

function loadCodec(historyDir: string): ImageCodec {
  return {
    image: (img) => {
      if (typeof img.blob !== "string") {
        return img;
      }
      const { blob, ...rest } = img;

      return { ...rest, data: readBlob(historyDir, blob) };
    },
  };
}

function mapList(list: unknown, fn: (v: unknown) => unknown): unknown {
  if (!Array.isArray(list)) {
    return list;
  }
  let changed = false;
  const out = list.map((v) => {
    const next = fn(v);
    changed ||= next !== v;

    return next;
  });

  return changed ? out : list;
}

function withField(obj: Json, key: string, next: unknown): Json {
  return next === obj[key] ? obj : { ...obj, [key]: next };
}

function mapCall(call: unknown, codec: ImageCodec): unknown {
  if (!isObject(call)) {
    return call;
  }
  const result = mapList(call.result, (block) => {
    if (!isObject(block) || block.type !== "image" || !isObject(block.source)) {
      return block;
    }

    return withField(block, "source", codec.image(block.source));
  });
  const children = mapList(call.children, (child) => {
    if (!isObject(child) || child.kind !== "tool_use") {
      return child;
    }

    return withField(child, "toolCall", mapCall(child.toolCall, codec));
  });

  return withField(withField(call, "result", result), "children", children);
}

function mapMessage(message: unknown, codec: ImageCodec): unknown {
  if (!isObject(message)) {
    return message;
  }
  const images = mapList(message.images, (img) =>
    isObject(img) ? codec.image(img) : img,
  );
  const toolCalls = mapList(message.toolCalls, (call) => mapCall(call, codec));

  return withField(
    withField(message, "images", images),
    "toolCalls",
    toolCalls,
  );
}

/** The message as stored: every image moved to a blob. Never changes the message it's given. */
export function externalizeImages(
  historyDir: string,
  message: unknown,
): { message: unknown; blobs: string[] } {
  const blobs = new Set<string>();
  const stored = mapMessage(message, storeCodec(historyDir, blobs));

  return { message: stored, blobs: [...blobs] };
}

/** The message as callers see it: every blob's data put back. */
export function restoreImages(historyDir: string, message: unknown): unknown {
  return mapMessage(message, loadCodec(historyDir));
}

/** Delete the blobs in `candidates` that no name in `inUse` keeps. */
export function sweepBlobs(
  historyDir: string,
  candidates: Iterable<string>,
  inUse: Set<string>,
): number {
  let removed = 0;
  for (const name of candidates) {
    if (inUse.has(name) || name.includes("/") || name.includes("..")) {
      continue;
    }
    try {
      fs.unlinkSync(path.join(blobsDir(historyDir), name));
      removed += 1;
    } catch {
      // Already gone.
    }
  }

  return removed;
}
