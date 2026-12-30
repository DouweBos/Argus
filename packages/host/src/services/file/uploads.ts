/**
 * Staging for chunked attachment uploads (the transfer channel), under
 * `ARGUS_HOME` so they never show up in the session's diff, plus the limits
 * and name rules `sessions.upload_attachment` shares.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { argusHomeDir } from "../../lib/argusHome";
import { appState } from "../../state";

/**
 * Cap for a single upload, now that chunking has replaced the framing limit.
 *
 * 512 MiB is a decision about the host's disk, not about the wire: a screen
 * recording or a repo-sized archive fits, while a hostile or runaway client
 * cannot fill a developer's Mac before the 7-day sweep reclaims the staging
 * directory. Enforced host-side as bytes arrive, never on the declared total.
 */
export const MAX_UPLOAD_BYTES = 512 * 1024 * 1024;

/**
 * What the legacy base64-in-JSON upload can still carry. The gateway's
 * WebSocket accepts 16 MiB frames and base64 inflates by 4/3, so 8 MiB is the
 * most that fits in one envelope. This is a limit of *that path*, not of an
 * attachment — clients that speak the chunked transfer channel get the full
 * {@link MAX_UPLOAD_BYTES}.
 */
export const MAX_BASE64_UPLOAD_BYTES = 8 * 1024 * 1024;

/** Staged uploads older than this are swept on the next upload. */
const UPLOAD_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Human-readable size, so the refusal says what to do about it. */
export function tooLargeMessage(name: string, limit: number): string {
  const cap = Math.round(limit / (1024 * 1024));

  return `"${name}" is larger than the ${cap} MB attachment limit`;
}

/**
 * Reserve a staging slot for a chunked attachment upload.
 *
 * The destination is fixed here, when the transfer is *opened* — a later chunk
 * carries only a transfer id, so it has nothing left to redirect.
 */
export async function prepareAttachmentDestination(
  id: string,
  name: string,
): Promise<{ dir: string; finalPath: string; stagingPath: string }> {
  if (!appState.sessions.has(id)) {
    throw `Session not found: ${id}`;
  }
  const dir = path.join(uploadsRoot(), id, crypto.randomUUID());
  await sweepExpired(path.join(uploadsRoot(), id));

  return {
    dir,
    finalPath: path.join(dir, safeName(name)),
    stagingPath: path.join(dir, `.${safeName(name)}.part`),
  };
}

function uploadsRoot(): string {
  return path.join(argusHomeDir(), "uploads");
}

/** Base64 encodes 3 bytes per 4 characters, minus any padding. */
export function approximateDecodedBytes(data: string): number {
  const padding = /=*$/.exec(data)?.[0].length ?? 0;

  return Math.floor((data.length * 3) / 4) - padding;
}

/**
 * Strip directories and leading dots so a client-supplied name can only ever
 * become a leaf inside the staging directory.
 */
export function safeName(name: string): string {
  const base = path
    .basename(name.replace(/\\/g, "/"))
    .replace(/[/\0]/g, "")
    .replace(/^\.+/, "")
    .trim();

  return base.length > 0 ? base.slice(0, 200) : "attachment";
}

/** Best-effort removal of stale staged uploads for a session. */
async function sweepExpired(sessionDir: string): Promise<void> {
  let entries: string[];
  try {
    entries = await fs.promises.readdir(sessionDir);
  } catch {
    return;
  }
  const cutoff = Date.now() - UPLOAD_TTL_MS;
  await Promise.all(
    entries.map(async (entry) => {
      const full = path.join(sessionDir, entry);
      try {
        const stat = await fs.promises.stat(full);
        if (stat.mtimeMs < cutoff) {
          await fs.promises.rm(full, { recursive: true, force: true });
        }
      } catch {
        // A concurrent upload or a permissions hiccup; leave it be.
      }
    }),
  );
}
