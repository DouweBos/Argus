/** Atomic writes for chat history: a crash leaves the old file or the new one, never half of either. */

import fs from "node:fs";
import path from "node:path";

function tempPath(file: string): string {
  return path.join(
    path.dirname(file),
    `.${path.basename(file)}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`,
  );
}

function commit(temp: string, fd: number, file: string): void {
  try {
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(temp, file);
}

export function writeFileAtomic(file: string, data: Buffer | string): void {
  const temp = tempPath(file);
  const fd = fs.openSync(temp, "w");
  try {
    fs.writeSync(fd, typeof data === "string" ? Buffer.from(data) : data);
  } catch (e) {
    fs.closeSync(fd);
    fs.rmSync(temp, { force: true });
    throw e;
  }
  commit(temp, fd, file);
}

/** One line per entry, written line by line so no single string holds the whole file. */
export function writeLinesAtomic(file: string, lines: Iterable<string>): void {
  const temp = tempPath(file);
  const fd = fs.openSync(temp, "w");
  try {
    for (const line of lines) {
      fs.writeSync(fd, `${line}\n`);
    }
  } catch (e) {
    fs.closeSync(fd);
    fs.rmSync(temp, { force: true });
    throw e;
  }
  commit(temp, fd, file);
}

/** Each non-empty line of a JSONL file, split on bytes so a big file never becomes one string. */
export function readLines(file: string): string[] {
  const buf = fs.readFileSync(file);
  const lines: string[] = [];
  let start = 0;
  while (start < buf.length) {
    let end = buf.indexOf(0x0a, start);
    if (end === -1) {
      end = buf.length;
    }
    if (end > start) {
      lines.push(buf.toString("utf8", start, end));
    }
    start = end + 1;
  }

  return lines;
}
