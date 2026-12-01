/** A runner's stdout and stderr as lines, and its exit once its output is in. */

import type { ChildProcess } from "node:child_process";
import { LineSplitter } from "./protocol";

/** `close` can trail `exit` forever while a grandchild holds the pipes. */
const DRAIN_MS = 250;

export function readChildLines(
  child: ChildProcess,
  on: {
    out: (line: string) => void;
    err: (line: string) => void;
    exit: (code: number | null, signal: string | null) => void;
    error: (e: Error) => void;
  },
): void {
  const out = new LineSplitter();
  const err = new LineSplitter();
  child.stdout?.on("data", (chunk: Buffer) => {
    for (const { line } of out.push(chunk)) {
      on.out(line);
    }
  });
  child.stderr?.on("data", (chunk: Buffer) => {
    for (const { line } of err.push(chunk)) {
      on.err(line);
    }
  });
  child.stdin?.on("error", () => undefined);
  child.stdout?.on("error", () => undefined);
  child.stderr?.on("error", () => undefined);
  child.on("error", on.error);

  let finished = false;
  const finish = (code: number | null, signal: string | null): void => {
    if (finished) {
      return;
    }
    finished = true;
    const tail = out.flush();
    if (tail) {
      on.out(tail.line);
    }
    const errTail = err.flush();
    if (errTail) {
      on.err(errTail.line);
    }
    on.exit(code, signal);
  };
  child.on("close", (code, signal) => finish(code, signal));
  child.on("exit", (code, signal) => {
    setTimeout(() => finish(code, signal), DRAIN_MS);
  });
}
