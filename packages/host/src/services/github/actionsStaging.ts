/**
 * Artifact zips staged on the host for a client on another machine (a Mac
 * attached to a remote host) to pull in chunks and save on its own disk.
 */

import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { downloadCiArtifact } from "./actions";

/** One chunk stays well under the gateway's message cap once base64'd. */
export const MAX_CHUNK_BYTES = 4 * 1024 * 1024;
const TTL_MS = 10 * 60_000;

interface Staged {
  file: string;
  size: number;
  timer: NodeJS.Timeout;
}

const staged = new Map<string, Staged>();

function stagingDir(): string {
  const dir = path.join(os.tmpdir(), "argus-ci-artifacts");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });

  return dir;
}

export function releaseCiArtifact(token: string): void {
  const entry = staged.get(token);
  if (!entry) {
    return;
  }
  clearTimeout(entry.timer);
  staged.delete(token);
  fs.rmSync(entry.file, { force: true });
}

/** Downloads the zip next to the host; read it with `readStagedCiArtifact`. */
export async function stageCiArtifact(
  repoRoot: string,
  artifactId: number,
): Promise<{ token: string; size: number }> {
  const token = randomUUID();
  const file = path.join(stagingDir(), `${token}.zip`);
  await downloadCiArtifact(repoRoot, artifactId, file);
  const size = fs.statSync(file).size;
  const timer = setTimeout(() => releaseCiArtifact(token), TTL_MS);
  timer.unref();
  staged.set(token, { file, size, timer });

  return { token, size };
}

export function readStagedCiArtifact(
  token: string,
  offset: number,
  length: number,
): { data: string; eof: boolean } {
  const entry = staged.get(token);
  if (!entry) {
    throw "That download expired. Start it again.";
  }
  const want = Math.min(
    length,
    MAX_CHUNK_BYTES,
    Math.max(0, entry.size - offset),
  );
  const buffer = Buffer.alloc(want);
  const fd = fs.openSync(entry.file, "r");
  try {
    fs.readSync(fd, buffer, 0, want, offset);
  } finally {
    fs.closeSync(fd);
  }

  return { data: buffer.toString("base64"), eof: offset + want >= entry.size };
}
