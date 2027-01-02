/**
 * Images an agent shows in its own message with `![alt](/absolute/path.png)`:
 * served by path, but only from the agent's session worktree(s), its
 * project's root or its scratchpad, and only real images of a bounded size.
 */

import { CHAT_IMAGE_CHUNK } from "@argus/conversation/chatImages";
import { readConversation } from "@argus/conversation/live";
import type {
  LocalImageChunk,
  LocalImageRefusal,
} from "@argus/remote-protocol";
import fs from "node:fs";
import path from "node:path";
import { appState } from "../../state";
import { capture } from "../telemetry/telemetry";
import { agentTmpDir } from "./agentTmp";

export const LOCAL_IMAGE_MAX_BYTES = 20 * 1024 * 1024;

const EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp"]);

/** Thrown with the reason, so callers can pass it on and count it. */
export class LocalImageError extends Error {
  constructor(readonly reason: LocalImageRefusal) {
    super(`Image not available: ${reason}`);
  }
}

export interface LocalImageRef {
  agentId?: string;
  sessionId?: string;
  /** A saved chat's project: only that root is allowed. */
  repoRoot?: string;
  /** The caller may read just this agent's chat, so the path must appear in it. */
  onlyShown?: boolean;
}

/** The media type the file's first bytes say, or null for anything else. */
export function sniffImageType(head: Buffer): string | null {
  if (
    head.length >= 8 &&
    head
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return "image/png";
  }
  if (
    head.length >= 3 &&
    head[0] === 0xff &&
    head[1] === 0xd8 &&
    head[2] === 0xff
  ) {
    return "image/jpeg";
  }
  const ascii = head.subarray(0, 12).toString("latin1");
  if (ascii.startsWith("GIF87a") || ascii.startsWith("GIF89a")) {
    return "image/gif";
  }
  if (ascii.startsWith("RIFF") && ascii.slice(8, 12) === "WEBP") {
    return "image/webp";
  }

  return null;
}

function realOrNull(p: string): string | null {
  try {
    return fs.realpathSync(p);
  } catch {
    return null;
  }
}

/** Where this agent's or session's images may come from, resolved through symlinks. */
export function allowedImageRoots(ref: LocalImageRef): string[] {
  const roots: string[] = [];
  const sessionId =
    ref.sessionId ??
    (ref.agentId ? appState.agents.get(ref.agentId)?.sessionId : undefined);
  const session = sessionId ? appState.sessions.get(sessionId) : undefined;
  if (session) {
    roots.push(session.path, session.repo_root);
    for (const linked of session.linked_repos ?? []) {
      roots.push(linked.worktree_path, linked.repo_root);
    }
  }
  if (ref.agentId && appState.agents.has(ref.agentId)) {
    try {
      roots.push(agentTmpDir(ref.agentId));
    } catch {
      // Not a UUID: no scratchpad.
    }
  }
  if (ref.repoRoot && !ref.agentId && !ref.sessionId) {
    roots.push(ref.repoRoot);
  }

  return [...new Set(roots.flatMap((r) => realOrNull(r) ?? []))];
}

function isInside(root: string, file: string): boolean {
  const rel = path.relative(root, file);

  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

/** The agent's own messages name this path in a markdown image. */
function chatShowsPath(agentId: string, file: string): boolean {
  const conv = readConversation(agentId);

  return (conv?.messages ?? []).some(
    (m) =>
      m.role === "assistant" &&
      m.textBlocks.some(
        (t) => t.includes(`](${file})`) || t.includes(`](<${file}>)`),
      ),
  );
}

/** `mtime` and size: a file that changes gets a new version, so apps show it as it is now. */
function versionOf(stat: fs.Stats): string {
  return `${Math.floor(stat.mtimeMs)}-${stat.size}`;
}

/**
 * Up to `CHAT_IMAGE_CHUNK` bytes of the image at `requested` from `offset`.
 * `version` at offset 0 is what the caller already has: a match answers
 * `unchanged` without data. Past offset 0 it must still match, so a file that
 * changes mid-transfer isn't stitched together.
 */
export function readLocalImage(
  ref: LocalImageRef,
  requested: string,
  offset = 0,
  version?: string,
): LocalImageChunk {
  if (!path.isAbsolute(requested)) {
    throw new LocalImageError("not_absolute");
  }
  if (!EXTENSIONS.has(path.extname(requested).toLowerCase())) {
    throw new LocalImageError("not_image");
  }
  if (
    ref.onlyShown &&
    (!ref.agentId || !chatShowsPath(ref.agentId, requested))
  ) {
    throw new LocalImageError("not_shown");
  }
  const file = realOrNull(requested);
  if (!file) {
    throw new LocalImageError("missing");
  }
  if (!allowedImageRoots(ref).some((root) => isInside(root, file))) {
    throw new LocalImageError("outside_roots");
  }
  let fd: number;
  try {
    fd = fs.openSync(file, "r");
  } catch {
    throw new LocalImageError("missing");
  }
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile()) {
      throw new LocalImageError("missing");
    }
    if (stat.size > LOCAL_IMAGE_MAX_BYTES) {
      throw new LocalImageError("too_large");
    }
    const head = Buffer.alloc(Math.min(16, stat.size));
    fs.readSync(fd, head, 0, head.length, 0);
    const mediaType = sniffImageType(head);
    if (!mediaType) {
      throw new LocalImageError("not_image");
    }
    const current = versionOf(stat);
    if (offset === 0 && version === current) {
      return {
        data: "",
        media_type: mediaType,
        bytes: stat.size,
        offset: 0,
        version: current,
        unchanged: true,
      };
    }
    if (offset > 0 && version !== undefined && version !== current) {
      throw new LocalImageError("changed");
    }
    const start = Math.min(offset, stat.size);
    const length = Math.min(CHAT_IMAGE_CHUNK, stat.size - start);
    const buf = Buffer.alloc(length);
    fs.readSync(fd, buf, 0, length, start);

    return {
      data: buf.toString("base64"),
      media_type: mediaType,
      bytes: stat.size,
      offset: start,
      version: current,
    };
  } finally {
    fs.closeSync(fd);
  }
}

/** `readLocalImage`, counted: an image served once per fetch, every refusal by reason. */
export function localImage(
  ref: LocalImageRef,
  requested: string,
  offset = 0,
  version?: string,
  via: "ipc" | "remote" = "ipc",
): LocalImageChunk {
  try {
    const chunk = readLocalImage(ref, requested, offset, version);
    if (chunk.offset === 0 && !chunk.unchanged) {
      capture("local_image_served", { via });
    }

    return chunk;
  } catch (e) {
    const reason = e instanceof LocalImageError ? e.reason : "missing";
    capture("local_image_refused", { reason, via });
    throw e instanceof LocalImageError ? e : new LocalImageError("missing");
  }
}
