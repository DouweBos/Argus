/**
 * Download a registry agent's binary archive into
 * `$ARGUS_HOME/tools/<id>/<version>/`, checking its SHA-256 when the registry
 * gives one. Everything lands in a staging folder first, so a failed or
 * mismatched download never leaves a half-installed version behind.
 */

import type { RegistryBinary } from "./schema";
import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { argusHomeDir } from "../../../lib/argusHome";

const execFileAsync = promisify(execFile);

const DOWNLOAD_TIMEOUT_MS = 10 * 60 * 1000;
/** Larger than any agent in the registry today by a wide margin. */
const MAX_DOWNLOAD_BYTES = 1024 * 1024 * 1024;

export interface InstalledBinary {
  dir: string;
  /** Absolute path of the executable. */
  command: string;
  /** SHA-256 of what was downloaded, checked or not. */
  sha256: string;
  /** The registry gave a checksum and the download matched it. */
  verified: boolean;
}

export function toolsDir(id: string): string {
  return path.join(argusHomeDir(), "tools", id);
}

export function versionDir(id: string, version: string): string {
  return path.join(toolsDir(id), version);
}

export async function installBinary(
  id: string,
  version: string,
  binary: RegistryBinary,
  fetcher: typeof fetch = fetch,
): Promise<InstalledBinary> {
  const target = versionDir(id, version);
  const staging = path.join(
    toolsDir(id),
    `.staging-${version}-${crypto.randomBytes(4).toString("hex")}`,
  );
  fs.mkdirSync(staging, { recursive: true });
  try {
    const download = path.join(staging, "download");
    const sha256 = await downloadTo(binary.archive, download, fetcher);
    if (binary.sha256 && binary.sha256 !== sha256) {
      throw `The download's checksum doesn't match the registry's (expected ${binary.sha256}, got ${sha256}). Nothing was installed.`;
    }
    const root = path.join(staging, "root");
    fs.mkdirSync(root);
    await unpack(download, root, binary.cmd);
    fs.rmSync(download, { force: true });
    resolveCommand(root, binary.cmd);
    fs.rmSync(target, { recursive: true, force: true });
    fs.renameSync(root, target);

    return {
      dir: target,
      command: resolveCommand(target, binary.cmd),
      sha256,
      verified: binary.sha256 !== null,
    };
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
}

async function downloadTo(
  url: string,
  file: string,
  fetcher: typeof fetch,
): Promise<string> {
  const res = await fetcher(url, {
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    redirect: "follow",
  });
  if (!res.ok || !res.body) {
    throw `Download failed (${res.status})`;
  }
  const hash = crypto.createHash("sha256");
  let bytes = 0;
  const source = Readable.fromWeb(
    res.body as Parameters<typeof Readable.fromWeb>[0],
  );
  source.on("data", (chunk: Buffer) => {
    bytes += chunk.length;
    if (bytes > MAX_DOWNLOAD_BYTES) {
      source.destroy(new Error("The download is larger than 1 GB"));
    }
    hash.update(chunk);
  });
  await pipeline(source, fs.createWriteStream(file, { mode: 0o600 }));

  return hash.digest("hex");
}

type ArchiveKind = "raw" | "tar" | "zip";

export function archiveKind(head: Buffer): ArchiveKind {
  if (head[0] === 0x1f && head[1] === 0x8b) {
    return "tar";
  }
  if (head.subarray(0, 3).toString("latin1") === "BZh") {
    return "tar";
  }
  if (
    head
      .subarray(0, 6)
      .equals(Buffer.from([0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00]))
  ) {
    return "tar";
  }
  if (head.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) {
    return "zip";
  }
  // A plain (uncompressed) tar has `ustar` at offset 257.
  if (head.subarray(257, 262).toString("latin1") === "ustar") {
    return "tar";
  }

  return "raw";
}

/** By content, not by URL: some entries point at a bare executable. */
async function unpack(file: string, root: string, cmd: string): Promise<void> {
  const fd = fs.openSync(file, "r");
  const head = Buffer.alloc(512);
  fs.readSync(fd, head, 0, head.length, 0);
  fs.closeSync(fd);

  switch (archiveKind(head)) {
    case "tar":
      await execFileAsync("tar", ["-xf", file, "-C", root]);
      break;
    case "zip":
      await execFileAsync("unzip", ["-q", "-o", file, "-d", root]).catch(() =>
        execFileAsync("tar", ["-xf", file, "-C", root]),
      );
      break;
    case "raw": {
      const dest = insideRoot(root, cmd);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.renameSync(file, dest);
      fs.chmodSync(dest, 0o755);
      break;
    }
  }
}

function insideRoot(root: string, cmd: string): string {
  const resolved = path.resolve(root, cmd);
  if (!resolved.startsWith(root + path.sep)) {
    throw `The registry's command (${cmd}) points outside the agent's folder`;
  }

  return resolved;
}

/** The executable, refusing anything that resolves outside the install. */
export function resolveCommand(root: string, cmd: string): string {
  const resolved = insideRoot(root, cmd);
  let real: string;
  try {
    real = fs.realpathSync(resolved);
  } catch {
    throw `The archive has no ${cmd}`;
  }
  if (!real.startsWith(fs.realpathSync(root) + path.sep)) {
    throw `The registry's command (${cmd}) points outside the agent's folder`;
  }
  const mode = fs.statSync(real).mode;
  if ((mode & 0o111) === 0) {
    fs.chmodSync(real, mode | 0o755);
  }

  return resolved;
}

/** Delete one installed version, or the agent's whole folder. */
export function removeInstall(id: string, version?: string): void {
  fs.rmSync(version ? versionDir(id, version) : toolsDir(id), {
    recursive: true,
    force: true,
  });
}
