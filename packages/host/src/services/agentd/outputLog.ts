/**
 * An agent's stdout, one line per entry, addressed by byte offset. A host that
 * reconnects replays from the offset its transcript store last saved.
 */

import type { LoggedLine } from "./protocol";
import fs from "node:fs";

export class OutputLog {
  private readonly fd: number;
  private bytes: number;

  constructor(
    readonly file: string,
    options: { truncate?: boolean } = {},
  ) {
    this.fd = fs.openSync(file, options.truncate ? "w" : "a", 0o600);
    this.bytes = fs.fstatSync(this.fd).size;
  }

  get size(): number {
    return this.bytes;
  }

  append(line: string): LoggedLine {
    const buf = Buffer.from(`${line}\n`, "utf8");
    fs.writeSync(this.fd, buf);
    const offset = this.bytes;
    this.bytes += buf.length;

    return { offset, end: this.bytes, line };
  }

  close(): void {
    try {
      fs.closeSync(this.fd);
    } catch {
      // Already closed.
    }
  }
}

/** Every line starting at or after `from`. */
export function readLoggedLines(file: string, from = 0): LoggedLine[] {
  let data: Buffer;
  try {
    data = fs.readFileSync(file);
  } catch {
    return [];
  }
  const lines: LoggedLine[] = [];
  let start = 0;
  for (let nl = data.indexOf(10); nl !== -1; nl = data.indexOf(10, start)) {
    if (start >= from) {
      lines.push({
        offset: start,
        end: nl + 1,
        line: data.subarray(start, nl).toString("utf8"),
      });
    }
    start = nl + 1;
  }

  return lines;
}

/** The line that starts at `offset`, if one does. */
export function readLoggedLineAt(
  file: string,
  offset: number,
): LoggedLine | null {
  const line = readLoggedLines(file, offset)[0];

  return line?.offset === offset ? line : null;
}
