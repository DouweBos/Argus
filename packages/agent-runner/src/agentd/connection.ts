/**
 * The host's link to `argus-agentd`: connect to it (starting it when nobody
 * has), spawn and reattach runners through it, and hand agents its stable MCP
 * endpoint. Without a daemon (tests, a missing bundle, a refused protocol)
 * runners spawn as plain children and die with the host, as they always did.
 */

import type { AgentRecord, AttachResult, StreamProtocol } from "./protocol";
import { argusHomeDir, createLogger, isIpcListening } from "@argus/host-kit";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { DaemonChild } from "./child";
import { AgentdClient } from "./client";
import { agentdLogPath, agentdSocketPath } from "./paths";

const log = createLogger("agentd");

const START_TIMEOUT_MS = 5000;

let connecting: Promise<AgentdClient | null> | null = null;
let client: AgentdClient | null = null;
let mcpUpstream: number | null = null;
const children = new Map<string, DaemonChild>();

/** The daemon's bundle, next to the host's; absent under tests and `tsx`. */
function daemonEntry(): string | null {
  const override = process.env.ARGUS_AGENTD_ENTRY;
  if (override) {
    return override;
  }
  const script = process.argv[1];
  if (!script) {
    return null;
  }
  const entry = path.join(path.dirname(script), "argus-agentd.js");

  return fs.existsSync(entry) ? entry : null;
}

export function agentdAvailable(): boolean {
  return process.env.ARGUS_AGENTD !== "0" && daemonEntry() !== null;
}

/** Connect once per host; null when there's no daemon to be had. */
export function connectAgentd(): Promise<AgentdClient | null> {
  if (!connecting) {
    connecting = establish().catch((e: unknown) => {
      log.warn(`agents won't survive a restart: ${String(e)}`);

      return null;
    });
  }

  return connecting;
}

export function agentdClient(): AgentdClient | null {
  return client && !client.isClosed ? client : null;
}

async function establish(): Promise<AgentdClient | null> {
  const entry = daemonEntry();
  if (process.env.ARGUS_AGENTD === "0" || !entry) {
    return null;
  }
  const home = argusHomeDir();
  const socketPath = agentdSocketPath(home);
  let connected = await tryConnect(socketPath);
  if (!connected) {
    startDaemon(entry, home);
    connected = await waitForDaemon(socketPath);
  }
  try {
    const hello = await connected.greet(process.env.ARGUS_VERSION ?? "dev");
    log.info(
      `connected to agent daemon ${hello.version} (pid ${hello.pid}, protocol ${hello.protocol})`,
    );
  } catch (e) {
    connected = await replaceRefusingDaemon(connected, entry, home, String(e));
  }
  adopt(connected);

  return connected;
}

/**
 * A daemon too old or too new to talk to: retire it when it has no agents,
 * else leave its agents be and run without one.
 */
async function replaceRefusingDaemon(
  refused: AgentdClient,
  entry: string,
  home: string,
  reason: string,
): Promise<AgentdClient> {
  try {
    await refused.request({ op: "shutdown" });
  } catch (e) {
    refused.close();
    throw `the agent daemon refused this host (${reason}) and still has agents (${String(e)})`;
  }
  refused.close();
  const socketPath = agentdSocketPath(home);
  await waitForSocketGone(socketPath);
  startDaemon(entry, home);
  const fresh = await waitForDaemon(socketPath);
  await fresh.greet(process.env.ARGUS_VERSION ?? "dev");
  log.info(`replaced an agent daemon that refused this host: ${reason}`);

  return fresh;
}

function adopt(connected: AgentdClient): void {
  client = connected;
  connected.on("event", (frame) => {
    const child = children.get(frame.agentId);
    if (!child || child.pid !== frame.pid) {
      return;
    }
    if (frame.ev === "out") {
      child.onOut(frame.line, frame.end);
    } else if (frame.ev === "err") {
      child.onErr(frame.line);
    } else {
      children.delete(frame.agentId);
      // Its log goes once the exit has been read through, not before.
      child.once("close", () =>
        connected.post({ op: "forget", agentId: frame.agentId }),
      );
      child.onExit(frame.code, frame.signal);
    }
  });
  connected.on("close", () => {
    if (client !== connected) {
      return;
    }
    client = null;
    log.warn("lost the agent daemon; its agents are gone with it");
    for (const [agentId, child] of children) {
      children.delete(agentId);
      child.onExit(1, null);
    }
  });
  announceMcpUpstream(connected);
}

function announceMcpUpstream(connected: AgentdClient): void {
  if (mcpUpstream !== null) {
    connected.post({ op: "mcp_upstream", port: mcpUpstream });
  }
}

/** The host's MCP server is listening: the daemon's proxy forwards agents there. */
export function noteMcpListening(port: number | null): void {
  mcpUpstream = port;
  const connected = agentdClient();
  if (connected) {
    announceMcpUpstream(connected);
    if (port === null) {
      connected.post({ op: "mcp_upstream", port: null });
    }
  }
}

function startDaemon(entry: string, home: string): void {
  const logFile = agentdLogPath(home);
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const out = fs.openSync(logFile, "a", 0o600);
  const args = entry.endsWith(".ts") ? ["--import", "tsx", entry] : [entry];
  const child = spawn(process.execPath, args, {
    cwd: home,
    detached: true,
    windowsHide: true,
    stdio: ["ignore", out, out],
    env: { ...process.env, ARGUS_HOME: home },
  });
  child.unref();
  fs.closeSync(out);
  log.info(`started agent daemon (pid ${child.pid ?? "?"})`);
}

async function tryConnect(socketPath: string): Promise<AgentdClient | null> {
  try {
    return await AgentdClient.connect(socketPath);
  } catch {
    return null;
  }
}

async function waitForDaemon(socketPath: string): Promise<AgentdClient> {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const connected = await tryConnect(socketPath);
    if (connected) {
      return connected;
    }
    await delay(50);
  }
  throw "the agent daemon didn't come up";
}

async function waitForSocketGone(socketPath: string): Promise<void> {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while ((await isIpcListening(socketPath)) && Date.now() < deadline) {
    await delay(50);
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---------------------------------------------------------------------------
// Agents
// ---------------------------------------------------------------------------

export interface DurableSpawn {
  agentId: string;
  command: string;
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
  protocol: StreamProtocol;
}

/** Spawn through the daemon; null when there's none, so the caller spawns itself. */
export async function spawnDurable(
  spec: DurableSpawn,
): Promise<DaemonChild | null> {
  const connected = await connectAgentd();
  if (!connected || connected.isClosed) {
    return null;
  }
  const child = new DaemonChild(connected, spec.agentId);
  try {
    const { pid } = await connected.spawn({
      op: "spawn",
      agentId: spec.agentId,
      command: spec.command,
      args: spec.args,
      cwd: spec.cwd,
      env: plainEnv(spec.env),
      protocol: spec.protocol,
      meta: null,
    });
    // Only now: until the reply, frames under this id are the old process's.
    child.pid = pid;
    children.set(spec.agentId, child);
  } catch (e) {
    throw `Couldn't start ${spec.command}: ${String(e)}`;
  }

  return child;
}

/** Take a running (or finished) agent back, replaying its output since `from`. */
export async function attachDurable(
  record: Pick<AgentRecord, "agentId" | "pid">,
  from: number,
): Promise<{ child: DaemonChild; attached: AttachResult }> {
  const connected = agentdClient();
  if (!connected) {
    throw "The agent daemon isn't connected";
  }
  // Listed first: the replay follows the reply in the same read.
  const child = new DaemonChild(connected, record.agentId, from);
  child.pid = record.pid;
  children.set(record.agentId, child);
  try {
    return { child, attached: await connected.attach(record.agentId, from) };
  } catch (e) {
    children.delete(record.agentId);
    throw e;
  }
}

export async function listDurableAgents(): Promise<AgentRecord[]> {
  const connected = agentdClient();

  return connected ? connected.list() : [];
}

export function setDurableMeta(agentId: string, meta: unknown): void {
  if (children.has(agentId)) {
    agentdClient()?.post({ op: "set_meta", agentId, meta });
  }
}

export function forgetDurable(agentId: string): void {
  agentdClient()?.post({ op: "forget", agentId });
}

export function signalDurable(agentId: string, signal: string): void {
  agentdClient()?.post({ op: "signal", agentId, signal });
}

/** Whether this agent's runner lives in the daemon. */
export function isDurable(agentId: string): boolean {
  return children.has(agentId);
}

/** Stdout offset the host has read through, for a transcript save to record. */
export function durableOffset(agentId: string): number | null {
  return children.get(agentId)?.deliveredOffset ?? null;
}

/** The MCP endpoint agents should be given: the daemon's, which survives the host. */
export function agentMcpEndpoint(): { port: number; token: string } | null {
  return agentdClient()?.hello?.mcp ?? null;
}

/** Leave the daemon and its agents running; the next host reattaches. */
export function disconnectAgentd(): void {
  const connected = client;
  client = null;
  connecting = null;
  children.clear();
  connected?.close();
}

function plainEnv(env: NodeJS.ProcessEnv): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (value !== undefined) {
      out[key] = value;
    }
  }

  return out;
}
