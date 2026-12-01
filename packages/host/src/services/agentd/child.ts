/**
 * A runner process the agent daemon owns, shaped like the `ChildProcess` the
 * runner handles already drive: stdin writes go to the daemon, its stdout and
 * stderr lines come back as streams.
 */

import type { AgentdClient } from "./client";
import type { RunnerChild } from "../llm/runners/child";
import { EventEmitter } from "node:events";
import { Readable, Writable } from "node:stream";

export class DaemonChild extends EventEmitter implements RunnerChild {
  readonly stdin: Writable;
  readonly stdout: Readable;
  readonly stderr: Readable;
  pid?: number;
  exitCode: number | null = null;
  signalCode: NodeJS.Signals | null = null;
  killed = false;
  /** End of the newest stdout line handed to a reader: where a replay resumes. */
  private delivered: number;
  /** End of the newest stdout line received, so a replay overlap isn't read twice. */
  private received: number;
  private exited = false;

  constructor(
    private readonly client: AgentdClient,
    readonly agentId: string,
    from = 0,
  ) {
    super();
    this.delivered = from;
    this.received = from;
    this.stdin = new Writable({
      write: (chunk: Buffer | string, _encoding, callback) => {
        if (this.exited) {
          callback(new Error("The agent's process has exited"));

          return;
        }
        client.post({ op: "write", agentId, data: chunk.toString() });
        callback();
      },
      final: (callback) => {
        client.post({ op: "end_stdin", agentId });
        callback();
      },
    });
    this.stdout = trackedReadable((end) => {
      this.delivered = end;
    });
    this.stderr = new Readable({ read: () => undefined });
  }

  get deliveredOffset(): number {
    return this.delivered;
  }

  onOut(line: string, end: number): void {
    if (this.exited || end <= this.received) {
      return;
    }
    this.received = end;
    pushLine(this.stdout, `${line}\n`, end);
  }

  /** A line from before the replay that still wants handling (an unanswered request). */
  injectLine(line: string): void {
    if (!this.exited) {
      this.stdout.push(`${line}\n`);
    }
  }

  onErr(line: string): void {
    if (!this.exited) {
      this.stderr.push(`${line}\n`);
    }
  }

  onExit(code: number | null, signal: string | null): void {
    if (this.exited) {
      return;
    }
    this.exited = true;
    this.exitCode = code;
    this.signalCode = signal as NodeJS.Signals | null;
    this.stdout.push(null);
    this.stderr.push(null);
    this.stdin.destroy();
    this.emit("exit", code, this.signalCode);
    // As a real child: `close` once its output has been read.
    this.stdout.once("end", () => this.emit("close", code, this.signalCode));
  }

  kill(signal: NodeJS.Signals | number = "SIGTERM"): boolean {
    if (this.exited) {
      return false;
    }
    this.killed = true;
    const name = typeof signal === "number" ? signalName(signal) : signal;
    this.client.post({ op: "signal", agentId: this.agentId, signal: name });

    return true;
  }
}

const chunkEnds = new WeakMap<Buffer, number>();

function pushLine(stream: Readable, text: string, end: number): void {
  const chunk = Buffer.from(text, "utf8");
  chunkEnds.set(chunk, end);
  stream.push(chunk);
}

/** A readable that reports each line's offset as it's handed to a reader, buffered or not. */
function trackedReadable(onDelivered: (end: number) => void): Readable {
  const stream = new Readable({ read: () => undefined });
  const emit = stream.emit.bind(stream);
  stream.emit = ((event: string | symbol, ...args: unknown[]) => {
    if (event === "data" && Buffer.isBuffer(args[0])) {
      const end = chunkEnds.get(args[0]);
      if (end !== undefined) {
        onDelivered(end);
      }
    }

    return emit(event, ...args);
  }) as typeof stream.emit;

  return stream;
}

const SIGNAL_NAMES: Record<number, string> = { 2: "SIGINT", 9: "SIGKILL" };

function signalName(signal: number): string {
  return SIGNAL_NAMES[signal] ?? "SIGTERM";
}
