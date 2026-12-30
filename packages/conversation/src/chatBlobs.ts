/**
 * Images in saved chats and live conversations live in `blobs/` beside the
 * history, one file per image named by its sha256 and type, written once and
 * shared by every chat that shows it. A message keeps a `ref` (sha256, size,
 * dimensions) where the base64 `data` was; a saved one also keeps the blob's
 * file name, so an older host can still put the data back.
 */

import { warn } from "@argus/host-kit";
import type { ImageBlobRef } from "@argus/remote-protocol";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { writeFileAtomic } from "./chatFiles";
import { imageSize } from "./imageSize";

export const BLOBS_DIR = "blobs";

const EXTENSIONS: Record<string, string> = {
  "image/gif": "gif",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const MEDIA_TYPES: Record<string, string> = {
  gif: "image/gif",
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  bin: "application/octet-stream",
};

const SHA256 = /^[0-9a-f]{64}$/;
/** Enough of a JPEG to get past its EXIF block to the frame header. */
const HEADER_BYTES = 64 * 1024;

type Json = Record<string, unknown>;

function isObject(v: unknown): v is Json {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function blobsDir(historyDir: string): string {
  return path.join(historyDir, BLOBS_DIR);
}

export function isSha256(value: unknown): value is string {
  return typeof value === "string" && SHA256.test(value);
}

function blobName(sha256: string, mediaType: unknown): string {
  const ext =
    (typeof mediaType === "string" && EXTENSIONS[mediaType.toLowerCase()]) ||
    "bin";

  return `${sha256}.${ext}`;
}

function refOf(bytes: Buffer, sha256: string): ImageBlobRef {
  const size = imageSize(bytes.subarray(0, HEADER_BYTES));

  return { sha256, bytes: bytes.length, ...(size ?? {}) };
}

/** Refs of blobs already read, so a chat loaded twice stats each image once. */
const refCache = new Map<string, ImageBlobRef>();
const REF_CACHE_MAX = 20_000;

function rememberRef(file: string, ref: ImageBlobRef): ImageBlobRef {
  if (refCache.size >= REF_CACHE_MAX) {
    refCache.clear();
  }
  refCache.set(file, ref);

  return ref;
}

/** Stores the image and returns its blob name and ref; null when the data isn't plain base64 that round-trips. */
function putBlob(
  historyDir: string,
  data: string,
  mediaType: unknown,
): { name: string; ref: ImageBlobRef } | null {
  if (data.length === 0) {
    return null;
  }
  const bytes = Buffer.from(data, "base64");
  if (bytes.toString("base64") !== data) {
    return null;
  }
  const sha = crypto.createHash("sha256").update(bytes).digest("hex");
  const name = blobName(sha, mediaType);
  const file = path.join(blobsDir(historyDir), name);
  if (!fs.existsSync(file)) {
    fs.mkdirSync(blobsDir(historyDir), { recursive: true });
    writeFileAtomic(file, bytes);
  }

  return { name, ref: rememberRef(file, refOf(bytes, sha)) };
}

/** The ref for a stored blob, read from its header; null when the file is gone. */
function refForBlob(historyDir: string, name: string): ImageBlobRef | null {
  const sha = name.split(".")[0];
  if (!isSha256(sha) || name.includes("/") || name.includes("\\")) {
    return null;
  }
  const file = path.join(blobsDir(historyDir), name);
  const cached = refCache.get(file);
  if (cached) {
    return cached;
  }
  let fd: number | null = null;
  try {
    fd = fs.openSync(file, "r");
    const head = Buffer.alloc(HEADER_BYTES);
    const read = fs.readSync(fd, head, 0, HEADER_BYTES, 0);
    const { size } = fs.fstatSync(fd);
    const dims = imageSize(head.subarray(0, read));

    return rememberRef(file, { sha256: sha, bytes: size, ...(dims ?? {}) });
  } catch {
    warn(`[chat-history] missing image blob ${name}`);

    return null;
  } finally {
    if (fd !== null) {
      fs.closeSync(fd);
    }
  }
}

/** A stored image's file and type by sha256 alone; null for a malformed sha or a blob that isn't there. */
export function findBlob(
  historyDir: string,
  sha256: string,
): { file: string; mediaType: string } | null {
  if (!isSha256(sha256)) {
    return null;
  }
  for (const [ext, mediaType] of Object.entries(MEDIA_TYPES)) {
    const file = path.join(blobsDir(historyDir), `${sha256}.${ext}`);
    if (fs.existsSync(file)) {
      return { file, mediaType };
    }
  }

  return null;
}

function readBlobBase64(historyDir: string, name: string): string {
  try {
    return fs
      .readFileSync(path.join(blobsDir(historyDir), name))
      .toString("base64");
  } catch {
    warn(`[chat-history] missing image blob ${name}`);

    return "";
  }
}

/** Swaps an image's data for a ref or blob and back, copying only what changes. */
interface ImageCodec {
  /** Unchanged → same object. */
  image: (img: Json) => Json;
}

/** In memory: data and blob names become refs, the data written to the store once. */
function refCodec(historyDir: string): ImageCodec {
  return {
    image: (img) => {
      if (typeof img.data === "string") {
        const put = putBlob(historyDir, img.data, img.media_type);
        if (!put) {
          return img;
        }
        const { data: _data, blob: _blob, ...rest } = img;

        return { ...rest, ref: put.ref };
      }
      if (typeof img.blob === "string") {
        const { blob, ...rest } = img;
        const ref = isObject(rest.ref)
          ? rest.ref
          : refForBlob(historyDir, blob);

        return ref ? { ...rest, ref } : img;
      }

      return img;
    },
  };
}

/** On disk: the blob's file name beside the ref. */
function storeCodec(historyDir: string, blobs: Set<string>): ImageCodec {
  const toRef = refCodec(historyDir);

  return {
    image: (img) => {
      if (typeof img.blob === "string" && typeof img.data !== "string") {
        // Loaded without its images: the reference stays, and still counts.
        blobs.add(img.blob);

        return img;
      }
      const withRef = toRef.image(img);
      const ref = withRef.ref;
      if (!isObject(ref) || !isSha256(ref.sha256)) {
        return withRef;
      }
      const name = blobName(ref.sha256, withRef.media_type);
      blobs.add(name);

      return { ...withRef, blob: name };
    },
  };
}

/** For a runner or an export: the bytes back in `data`. */
function resolveCodec(historyDir: string): ImageCodec {
  return {
    image: (img) => {
      if (typeof img.data === "string") {
        return img;
      }
      let name: string | null = typeof img.blob === "string" ? img.blob : null;
      if (!name && isObject(img.ref) && isSha256(img.ref.sha256)) {
        const found = findBlob(historyDir, img.ref.sha256);
        name = found ? path.basename(found.file) : null;
      }
      if (!name) {
        return img;
      }
      const { blob: _blob, ref: _ref, ...rest } = img;

      return { ...rest, data: readBlobBase64(historyDir, name) };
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

/** The message as callers hold it: every image a ref, inline data written to the store. */
export function refImages(historyDir: string, message: unknown): unknown {
  return mapMessage(message, refCodec(historyDir));
}

/** The message with every image's bytes inline, for what needs them: a runner, an export. */
export function resolveImages(historyDir: string, message: unknown): unknown {
  return mapMessage(message, resolveCodec(historyDir));
}

/** The sha256 of every image ref in the message, sub-agent calls included. */
export function imageShas(
  message: unknown,
  into = new Set<string>(),
): Set<string> {
  mapMessage(message, {
    image: (img) => {
      if (isObject(img.ref) && isSha256(img.ref.sha256)) {
        into.add(img.ref.sha256);
      }

      return img;
    },
  });

  return into;
}

let keeper: (() => Set<string>) | null = null;

/** Images something besides saved chats still shows (live conversations), by sha256. */
export function setBlobKeeper(fn: (() => Set<string>) | null): void {
  keeper = fn;
}

/** Delete the blobs in `candidates` that no name in `inUse` keeps. */
export function sweepBlobs(
  historyDir: string,
  candidates: Iterable<string>,
  inUse: Set<string>,
): number {
  let removed = 0;
  const kept = keeper?.() ?? new Set<string>();
  for (const name of candidates) {
    if (
      inUse.has(name) ||
      kept.has(name.split(".")[0]) ||
      name.includes("/") ||
      name.includes("..")
    ) {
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

/** Each image as its type and ref, never its bytes: for a reader that gets text. */
export function describeImages(message: unknown): unknown {
  return mapMessage(message, {
    image: ({ data: _data, blob: _blob, ref, ...rest }) => ({
      ...rest,
      image: isObject(ref) ? "stored" : "inline, not shown",
      ...(isObject(ref) ? ref : {}),
    }),
  });
}
