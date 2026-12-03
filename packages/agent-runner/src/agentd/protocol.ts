/**
 * Wire protocol between the host and `argus-agentd`: newline-delimited JSON
 * over one owner-only Unix socket in `ARGUS_HOME`.
 *
 * The daemon outlives host updates, so a newer host talks to an older daemon.
 * `hello`, `list` and `shutdown` keep their shape in every version: they are
 * how two builds find out they can't talk, and how a host retires a daemon it
 * can't use. Anything else may change with the version.
 */

/** Newest protocol this build speaks. */
export const AGENTD_PROTOCOL = 1;
/** Oldest protocol this build still speaks. */
export const AGENTD_MIN_PROTOCOL = 1;

export interface ProtocolRange {
  min: number;
  max: number;
}

/** The version both sides speak, or null when their ranges don't meet. */
export function negotiateProtocol(
  a: ProtocolRange,
  b: ProtocolRange,
): number | null {
  const version = Math.min(a.max, b.max);

  return version >= Math.max(a.min, b.min) ? version : null;
}

/**
 * How the daemon spots a request the runner is waiting on an answer for, so a
 * host that wasn't connected when it went out still gets to answer it.
 */
export type StreamProtocol = "jsonrpc" | "none" | "stream-json";

export interface AgentExit {
  code: number | null;
  signal: string | null;
  at: number;
}

export interface AgentRecord {
  agentId: string;
  pid: number;
  command: string;
  args: string[];
  cwd: string;
  protocol: StreamProtocol;
  startedAt: number;
  /** Null while it runs. */
  exit: AgentExit | null;
  /** Host-owned: runner, session and spawn plan. The daemon only keeps it. */
  meta: unknown;
  /** Bytes of stdout logged so far. */
  logSize: number;
}

/** A logged stdout line; `end` is where the next one starts. */
export interface LoggedLine {
  offset: number;
  end: number;
  line: string;
}

export interface HelloResult {
  protocol: number;
  version: string;
  pid: number;
  /** Agents' stable MCP endpoint, proxied to whichever host is up. */
  mcp: { port: number; token: string } | null;
}

export interface SpawnResult {
  pid: number;
}

export interface AttachResult {
  pid: number;
  /** Requests still waiting on an answer that went out before `from`. */
  pending: LoggedLine[];
  exit: AgentExit | null;
}

export type AgentdRequest =
  | {
      op: "spawn";
      agentId: string;
      command: string;
      args: string[];
      cwd: string;
      env: Record<string, string>;
      protocol: StreamProtocol;
      meta: unknown;
    }
  | { op: "attach"; agentId: string; from: number }
  | { op: "end_stdin"; agentId: string }
  | { op: "forget"; agentId: string }
  | { op: "hello"; min: number; max: number; client: string }
  | { op: "list" }
  | { op: "mcp_upstream"; port: number | null }
  | { op: "set_meta"; agentId: string; meta: unknown }
  | { op: "shutdown"; force?: boolean }
  | { op: "signal"; agentId: string; signal: string }
  | { op: "write"; agentId: string; data: string };

export type RequestFrame = AgentdRequest & { id: number };

export type ResponseFrame =
  | { id: number; ok: false; error: string }
  | { id: number; ok: true; result: unknown };

/** `pid` tells a respawn's process from the one it replaced under the same id. */
export type EventFrame =
  | {
      ev: "exit";
      agentId: string;
      pid: number;
      code: number | null;
      signal: string | null;
    }
  | { ev: "err"; agentId: string; pid: number; line: string }
  | (LoggedLine & { ev: "out"; agentId: string; pid: number });

export function encodeFrame(frame: object): string {
  return `${JSON.stringify(frame)}\n`;
}

/** Splits a byte stream into lines, keeping each line's byte length. */
export class LineSplitter {
  private rest: Buffer = Buffer.alloc(0);

  push(chunk: Buffer | string): { line: string; bytes: number }[] {
    const data = Buffer.concat([
      this.rest,
      typeof chunk === "string" ? Buffer.from(chunk) : chunk,
    ]);
    const lines: { line: string; bytes: number }[] = [];
    let start = 0;
    for (let nl = data.indexOf(10); nl !== -1; nl = data.indexOf(10, start)) {
      lines.push({
        line: data.subarray(start, nl).toString("utf8"),
        bytes: nl + 1 - start,
      });
      start = nl + 1;
    }
    this.rest = data.subarray(start);

    return lines;
  }

  /** Whatever is left without a trailing newline. */
  flush(): { line: string; bytes: number } | null {
    if (this.rest.length === 0) {
      return null;
    }
    const tail = { line: this.rest.toString("utf8"), bytes: this.rest.length };
    this.rest = Buffer.alloc(0);

    return tail;
  }
}
