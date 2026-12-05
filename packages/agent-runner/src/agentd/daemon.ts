/**
 * `argus-agentd`: owns agent runner processes so they outlive the host. One
 * per `ARGUS_HOME`. It spawns runners for the host, keeps their pipes, logs
 * their stdout for replay, forwards the host's stdin writes, reaps exits and
 * records their codes. It quits once it has no agents and no host.
 *
 * Plain Node with no host imports beyond this directory: it keeps running
 * across host updates, so it must not depend on anything a new host changes.
 */

import { cliInvocation, killTree, removeStaleSocket } from "@argus/host-kit";
import { type ChildProcess, spawn as nodeSpawn } from "node:child_process";
import fs from "node:fs";
import type net from "node:net";
import { readChildLines } from "./childLines";
import { McpProxy } from "./mcpProxy";
import { OutputLog, readLoggedLines } from "./outputLog";
import {
  agentDir,
  agentsDir,
  agentStdoutPath,
  agentdSocketPath,
} from "./paths";
import { PendingRequests } from "./pending";
import {
  AGENTD_MIN_PROTOCOL,
  AGENTD_PROTOCOL,
  type AgentdRequest,
  type AgentRecord,
  type AttachResult,
  encodeFrame,
  type EventFrame,
  type HelloResult,
  LineSplitter,
  negotiateProtocol,
  type RequestFrame,
} from "./protocol";
import { loadLeftRecords, persistRecord } from "./records";
import { listenOwnerOnly } from "./socket";

export interface AgentDaemonOptions {
  home: string;
  version: string;
  spawn?: typeof nodeSpawn;
  /** Quit this long after the last agent and host are gone. */
  idleExitMs?: number;
  log?: (line: string) => void;
  /** Called once the daemon has stopped; the binary exits the process. */
  onStopped?: () => void;
  mcpWaitMs?: number;
}

interface Agent {
  record: AgentRecord;
  child: ChildProcess | null;
  log: OutputLog | null;
  pending: PendingRequests;
  stdin: LineSplitter;
  subscribers: Set<Conn>;
}

interface Conn {
  socket: net.Socket;
  protocol: number | null;
  /** Its MCP server, which agents reach through the proxy. */
  upstream: boolean;
}

export class AgentDaemon {
  private readonly agents = new Map<string, Agent>();
  private readonly conns = new Set<Conn>();
  private readonly proxy: McpProxy;
  private server: net.Server | null = null;
  private mcpPort: number | null = null;
  private idleTimer: NodeJS.Timeout | null = null;
  private stopped = false;
  private readonly spawnChild: typeof nodeSpawn;
  private readonly log: (line: string) => void;

  constructor(private readonly opts: AgentDaemonOptions) {
    this.spawnChild = opts.spawn ?? nodeSpawn;
    this.log = opts.log ?? (() => undefined);
    this.proxy = new McpProxy(opts.mcpWaitMs);
  }

  get socketPath(): string {
    return agentdSocketPath(this.opts.home);
  }

  async start(): Promise<void> {
    fs.mkdirSync(agentsDir(this.opts.home), { recursive: true, mode: 0o700 });
    this.loadRecords();
    this.server = await listenOwnerOnly(this.socketPath, (socket) =>
      this.accept(socket),
    );
    try {
      this.mcpPort = await this.proxy.listen();
    } catch (e) {
      this.log(`mcp proxy failed to listen: ${String(e)}`);
    }
    this.log(
      `listening on ${this.socketPath} (protocol ${AGENTD_MIN_PROTOCOL}-${AGENTD_PROTOCOL}), ${this.agents.size} known agent(s)`,
    );
    this.scheduleIdleExit();
  }

  stop(): void {
    if (this.stopped) {
      return;
    }
    this.stopped = true;
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
    }
    this.proxy.close();
    for (const conn of this.conns) {
      conn.socket.destroy();
    }
    this.server?.close();
    removeStaleSocket(this.socketPath);
    // Their pipes end with us, so they can't carry on anyway.
    for (const agent of this.agents.values()) {
      agent.child?.kill("SIGTERM");
      agent.log?.close();
      agent.log = null;
    }
    this.log("stopped");
    this.opts.onStopped?.();
  }

  // -------------------------------------------------------------------------
  // Records
  // -------------------------------------------------------------------------

  private loadRecords(): void {
    for (const record of loadLeftRecords(this.opts.home)) {
      this.agents.set(record.agentId, {
        record,
        child: null,
        log: null,
        pending: new PendingRequests("none"),
        stdin: new LineSplitter(),
        subscribers: new Set(),
      });
    }
  }

  private persist(record: AgentRecord): void {
    try {
      persistRecord(this.opts.home, record);
    } catch (e) {
      this.log(`[${record.agentId}] record not saved: ${String(e)}`);
    }
  }

  // -------------------------------------------------------------------------
  // Socket
  // -------------------------------------------------------------------------

  private accept(socket: net.Socket): void {
    const conn: Conn = { socket, protocol: null, upstream: false };
    this.conns.add(conn);
    this.cancelIdleExit();
    const lines = new LineSplitter();
    socket.on("data", (chunk) => {
      for (const { line } of lines.push(chunk)) {
        if (line.trim()) {
          this.onFrame(conn, line);
        }
      }
    });
    socket.on("error", () => undefined);
    socket.on("close", () => {
      this.conns.delete(conn);
      for (const agent of this.agents.values()) {
        agent.subscribers.delete(conn);
      }
      if (conn.upstream) {
        this.proxy.setUpstream(null);
      }
      this.scheduleIdleExit();
    });
  }

  private send(conn: Conn, frame: object): void {
    if (!conn.socket.destroyed) {
      conn.socket.write(encodeFrame(frame));
    }
  }

  private onFrame(conn: Conn, raw: string): void {
    let frame: RequestFrame;
    try {
      frame = JSON.parse(raw) as RequestFrame;
    } catch {
      return;
    }
    try {
      const result = this.handle(conn, frame);
      this.send(conn, { id: frame.id, ok: true, result: result ?? null });
      if (frame.op === "attach") {
        this.replay(conn, frame.agentId, frame.from);
      }
    } catch (e) {
      this.send(conn, {
        id: frame.id,
        ok: false,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }

  private handle(conn: Conn, req: AgentdRequest): unknown {
    if (req.op === "hello") {
      return this.hello(conn, req);
    }
    if (req.op === "list") {
      return [...this.agents.values()].map((a) => a.record);
    }
    if (req.op === "shutdown") {
      const live = [...this.agents.values()].filter((a) => !a.record.exit);
      if (live.length > 0 && !req.force) {
        throw new Error(`${live.length} agent(s) still running`);
      }
      for (const agent of live) {
        agent.child?.kill("SIGKILL");
      }
      setImmediate(() => this.stop());

      return null;
    }
    if (conn.protocol === null) {
      throw new Error("say hello first");
    }
    switch (req.op) {
      case "spawn":
        return this.spawn(conn, req);
      case "attach":
        return this.attach(req.agentId, req.from);
      case "write":
        this.write(req.agentId, req.data);

        return null;
      case "end_stdin":
        this.agent(req.agentId).child?.stdin?.end();

        return null;
      case "signal":
        return this.signal(req.agentId, req.signal);
      case "set_meta": {
        const agent = this.agent(req.agentId);
        agent.record.meta = req.meta;
        this.persist(agent.record);

        return null;
      }
      case "forget":
        this.forget(req.agentId);

        return null;
      case "mcp_upstream":
        conn.upstream = req.port !== null;
        this.proxy.setUpstream(req.port);

        return null;
    }
  }

  private hello(
    conn: Conn,
    req: Extract<AgentdRequest, { op: "hello" }>,
  ): HelloResult {
    const protocol = negotiateProtocol(
      { min: AGENTD_MIN_PROTOCOL, max: AGENTD_PROTOCOL },
      { min: req.min, max: req.max },
    );
    if (protocol === null) {
      throw new Error(
        `protocol mismatch: daemon ${this.opts.version} speaks ${AGENTD_MIN_PROTOCOL}-${AGENTD_PROTOCOL}, host ${req.client} speaks ${req.min}-${req.max}`,
      );
    }
    conn.protocol = protocol;

    return {
      protocol,
      version: this.opts.version,
      pid: process.pid,
      mcp:
        this.mcpPort === null
          ? null
          : { port: this.mcpPort, token: this.proxy.token },
    };
  }

  private agent(agentId: string): Agent {
    const agent = this.agents.get(agentId);
    if (!agent) {
      throw new Error(`unknown agent ${agentId}`);
    }

    return agent;
  }

  // -------------------------------------------------------------------------
  // Agents
  // -------------------------------------------------------------------------

  private spawn(
    conn: Conn,
    req: Extract<AgentdRequest, { op: "spawn" }>,
  ): { pid: number } {
    const existing = this.agents.get(req.agentId);
    if (existing && !existing.record.exit) {
      throw new Error(`agent ${req.agentId} is already running`);
    }
    if (existing) {
      this.forget(req.agentId);
    }
    fs.mkdirSync(agentDir(this.opts.home, req.agentId), {
      recursive: true,
      mode: 0o700,
    });
    const cli = cliInvocation(req.command, req.args);
    const child = this.spawnChild(cli.command, cli.args, {
      cwd: req.cwd,
      env: req.env,
      stdio: ["pipe", "pipe", "pipe"],
      ...cli.options,
    });
    if (child.pid === undefined) {
      // The error event carries the reason; it's already on its way.
      child.on("error", () => undefined);
      throw new Error(`could not start ${req.command}`);
    }
    const record: AgentRecord = {
      agentId: req.agentId,
      pid: child.pid,
      command: req.command,
      args: req.args,
      cwd: req.cwd,
      protocol: req.protocol,
      startedAt: Date.now(),
      exit: null,
      meta: req.meta,
      logSize: 0,
    };
    const agent: Agent = {
      record,
      child,
      log: new OutputLog(agentStdoutPath(this.opts.home, req.agentId), {
        truncate: true,
      }),
      pending: new PendingRequests(req.protocol),
      stdin: new LineSplitter(),
      subscribers: new Set([conn]),
    };
    this.agents.set(req.agentId, agent);
    this.persist(record);
    this.wire(agent, child);
    this.cancelIdleExit();
    this.log(`[${req.agentId}] spawned ${req.command} as ${child.pid}`);

    return { pid: child.pid };
  }

  private wire(agent: Agent, child: ChildProcess): void {
    const { agentId, pid } = agent.record;
    readChildLines(child, {
      out: (line) => {
        if (!agent.log) {
          return;
        }
        const logged = agent.log.append(line);
        agent.record.logSize = logged.end;
        agent.pending.fromChild(line, logged.offset);
        this.broadcast(agent, { ev: "out", agentId, pid, ...logged });
      },
      err: (line) => this.broadcast(agent, { ev: "err", agentId, pid, line }),
      error: (e) => this.log(`[${agentId}] ${String(e)}`),
      exit: (code, signal) => {
        agent.record.exit = { code, signal, at: Date.now() };
        agent.child = null;
        this.persist(agent.record);
        this.broadcast(agent, { ev: "exit", agentId, pid, code, signal });
        this.log(`[${agentId}] exited (${code ?? signal})`);
        this.scheduleIdleExit();
      },
    });
  }

  private broadcast(agent: Agent, frame: EventFrame): void {
    for (const conn of agent.subscribers) {
      this.send(conn, frame);
    }
  }

  private attach(agentId: string, from: number): AttachResult {
    const agent = this.agent(agentId);
    const file = agentStdoutPath(this.opts.home, agentId);
    const offsets = agent.pending.offsets().filter((o) => o < from);
    const pending =
      offsets.length === 0
        ? []
        : readLoggedLines(file, offsets[0]).filter((l) =>
            offsets.includes(l.offset),
          );

    return { pid: agent.record.pid, pending, exit: agent.record.exit };
  }

  /** After the attach reply: the log since `from`, then live lines. */
  private replay(conn: Conn, agentId: string, from: number): void {
    const agent = this.agents.get(agentId);
    if (!agent) {
      return;
    }
    const file = agentStdoutPath(this.opts.home, agentId);
    const { pid } = agent.record;
    for (const logged of readLoggedLines(file, from)) {
      this.send(conn, { ev: "out", agentId, pid, ...logged });
    }
    if (agent.record.exit) {
      const { code, signal } = agent.record.exit;
      this.send(conn, { ev: "exit", agentId, pid, code, signal });
    } else {
      agent.subscribers.add(conn);
    }
  }

  private write(agentId: string, data: string): void {
    const agent = this.agent(agentId);
    const stdin = agent.child?.stdin;
    if (!stdin || stdin.destroyed || stdin.writableEnded) {
      throw new Error(`agent ${agentId} isn't running`);
    }
    for (const { line } of agent.stdin.push(data)) {
      agent.pending.toChild(line);
    }
    stdin.write(data);
  }

  private signal(agentId: string, signal: string): boolean {
    const child = this.agent(agentId).child;
    if (!child) {
      return false;
    }

    // A `.cmd` shim's cmd.exe dies alone on Windows; the runner behind it must too.
    if (process.platform === "win32" && child.pid !== undefined) {
      killTree(child.pid, signal as NodeJS.Signals);

      return true;
    }

    return child.kill(signal as NodeJS.Signals);
  }

  private forget(agentId: string): void {
    const agent = this.agents.get(agentId);
    if (!agent) {
      return;
    }
    if (!agent.record.exit) {
      throw new Error(`agent ${agentId} is still running`);
    }
    agent.log?.close();
    this.agents.delete(agentId);
    fs.rmSync(agentDir(this.opts.home, agentId), {
      recursive: true,
      force: true,
    });
  }

  // -------------------------------------------------------------------------
  // Lifetime
  // -------------------------------------------------------------------------

  private scheduleIdleExit(): void {
    if (this.stopped || this.idleTimer) {
      return;
    }
    if (this.conns.size > 0 || this.hasLiveAgents()) {
      return;
    }
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null;
      if (this.conns.size === 0 && !this.hasLiveAgents()) {
        this.stop();
      }
    }, this.opts.idleExitMs ?? 5000);
  }

  private cancelIdleExit(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  private hasLiveAgents(): boolean {
    for (const agent of this.agents.values()) {
      if (!agent.record.exit) {
        return true;
      }
    }

    return false;
  }
}
