import type { EventFrame } from "./protocol";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { AgentdClient } from "./client";
import { AgentDaemon } from "./daemon";
import { agentRecordPath, agentdSocketPath } from "./paths";
import { AGENTD_PROTOCOL } from "./protocol";

/** Echoes each stdin line back; `{"exit":n}` exits with n. */
const RUNNER = `
const rl = require("node:readline").createInterface({ input: process.stdin });
process.stdout.write(JSON.stringify({ type: "ready" }) + "\\n");
rl.on("line", (line) => {
  const msg = JSON.parse(line);
  if (msg.exit !== undefined) process.exit(msg.exit);
  if (msg.ask) {
    process.stdout.write(JSON.stringify({ type: "control_request", request_id: msg.ask, request: { subtype: "can_use_tool" } }) + "\\n");
    return;
  }
  process.stdout.write(JSON.stringify({ type: "echo", got: msg }) + "\\n");
});
`;

const homes: string[] = [];
const daemons: AgentDaemon[] = [];
const clients: AgentdClient[] = [];

function tempHome(): string {
  // Short: a Unix socket path can't be much over 100 bytes.
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "agd-"));
  homes.push(home);
  fs.writeFileSync(path.join(home, "runner.js"), RUNNER);

  return home;
}

async function startDaemon(
  home: string,
  extra: Partial<ConstructorParameters<typeof AgentDaemon>[0]> = {},
): Promise<AgentDaemon> {
  const daemon = new AgentDaemon({
    home,
    version: "test",
    idleExitMs: 60_000,
    ...extra,
  });
  await daemon.start();
  daemons.push(daemon);

  return daemon;
}

async function connect(home: string): Promise<AgentdClient> {
  const client = await AgentdClient.connect(agentdSocketPath(home));
  clients.push(client);
  await client.greet("test");

  return client;
}

function collect(client: AgentdClient): EventFrame[] {
  const frames: EventFrame[] = [];
  client.on("event", (frame) => frames.push(frame));

  return frames;
}

async function until(check: () => boolean, ms = 5000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) {
      throw new Error("timed out");
    }
    await new Promise((r) => setTimeout(r, 10));
  }
}

function spawnRunner(client: AgentdClient, home: string, agentId = "a1") {
  return client.spawn({
    op: "spawn",
    agentId,
    command: process.execPath,
    args: [path.join(home, "runner.js")],
    cwd: home,
    env: { PATH: process.env.PATH ?? "" },
    protocol: "stream-json",
    meta: { note: "host-owned" },
  });
}

function outLines(frames: EventFrame[]): string[] {
  return frames.flatMap((f) => (f.ev === "out" ? [f.line] : []));
}

describe("agent daemon", () => {
  afterEach(() => {
    for (const client of clients.splice(0)) {
      client.close();
    }
    for (const daemon of daemons.splice(0)) {
      daemon.stop();
    }
  });

  it("refuses a host whose protocol it doesn't speak", async () => {
    const home = tempHome();
    await startDaemon(home);
    const client = await AgentdClient.connect(agentdSocketPath(home));
    clients.push(client);

    await expect(
      client.request({
        op: "hello",
        min: AGENTD_PROTOCOL + 1,
        max: AGENTD_PROTOCOL + 2,
        client: "future",
      }),
    ).rejects.toMatch(/protocol mismatch/);
    // Nothing but hello, list and shutdown before a hello succeeds.
    await expect(
      client.request({ op: "attach", agentId: "x", from: 0 }),
    ).rejects.toMatch(/hello/);
    await expect(client.list()).resolves.toEqual([]);
  });

  it("keeps an agent through a host disconnect and replays from an offset", async () => {
    const home = tempHome();
    await startDaemon(home);
    const first = await connect(home);
    const frames = collect(first);
    const { pid } = await spawnRunner(first, home);
    first.post({ op: "write", agentId: "a1", data: '{"n":1}\n' });
    await until(() => outLines(frames).length === 2);
    const seen = frames.at(-1);
    if (seen?.ev !== "out") {
      throw new Error("expected output");
    }
    first.close();

    // The host is gone; the agent keeps talking into its log.
    const second = await connect(home);
    const [record] = await second.list();
    expect(record).toMatchObject({
      agentId: "a1",
      pid,
      exit: null,
      meta: { note: "host-owned" },
    });
    const replayed = collect(second);
    const attached = await second.attach("a1", seen.end);
    expect(attached).toMatchObject({ pid, pending: [], exit: null });
    second.post({ op: "write", agentId: "a1", data: '{"n":2}\n' });
    await until(() => outLines(replayed).length === 1);
    expect(outLines(replayed)).toEqual(['{"type":"echo","got":{"n":2}}']);
    // From zero it's everything, in order, once.
    const third = await connect(home);
    const all = collect(third);
    await third.attach("a1", 0);
    await until(() => outLines(all).length === 3);
    expect(outLines(all)).toEqual([
      '{"type":"ready"}',
      '{"type":"echo","got":{"n":1}}',
      '{"type":"echo","got":{"n":2}}',
    ]);
  });

  it("hands an unanswered request to the next host", async () => {
    const home = tempHome();
    await startDaemon(home);
    const first = await connect(home);
    const frames = collect(first);
    await spawnRunner(first, home);
    first.post({ op: "write", agentId: "a1", data: '{"ask":"r1"}\n' });
    first.post({ op: "write", agentId: "a1", data: '{"ask":"r2"}\n' });
    await until(() => outLines(frames).length === 3);
    // r1 is answered, r2 isn't.
    first.post({
      op: "write",
      agentId: "a1",
      data: '{"type":"control_response","response":{"request_id":"r1"}}\n{"n":0}\n',
    });
    // The runner echoes both lines.
    await until(() => outLines(frames).length === 5);
    const last = frames.at(-1) as Extract<EventFrame, { ev: "out" }>;
    first.close();

    const second = await connect(home);
    const attached = await second.attach("a1", last.end);
    expect(attached.pending.map((p) => JSON.parse(p.line).request_id)).toEqual([
      "r2",
    ]);
  });

  it("reaps an exit and keeps its code until the host forgets it", async () => {
    const home = tempHome();
    await startDaemon(home);
    const client = await connect(home);
    const frames = collect(client);
    await spawnRunner(client, home);
    client.post({ op: "write", agentId: "a1", data: '{"exit":3}\n' });
    await until(() => frames.some((f) => f.ev === "exit"));
    expect(frames.find((f) => f.ev === "exit")).toMatchObject({
      code: 3,
      signal: null,
    });
    const [record] = await client.list();
    expect(record?.exit?.code).toBe(3);

    await client.request({ op: "forget", agentId: "a1" });
    await expect(client.list()).resolves.toEqual([]);
    expect(fs.existsSync(path.join(home, "agents", "a1"))).toBe(false);
  });

  it("won't forget or be shut down under a running agent", async () => {
    const home = tempHome();
    await startDaemon(home);
    const client = await connect(home);
    await spawnRunner(client, home);
    await expect(
      client.request({ op: "forget", agentId: "a1" }),
    ).rejects.toMatch(/still running/);
    await expect(client.request({ op: "shutdown" })).rejects.toMatch(
      /still running/,
    );
    await expect(spawnRunner(client, home)).rejects.toMatch(/already running/);
  });

  it("reports agents a dead daemon left behind as lost", async () => {
    const home = tempHome();
    fs.mkdirSync(path.join(home, "agents", "gone"), { recursive: true });
    fs.writeFileSync(
      agentRecordPath(home, "gone"),
      JSON.stringify({
        agentId: "gone",
        pid: 999_999,
        command: "claude",
        args: [],
        cwd: home,
        protocol: "stream-json",
        startedAt: 1,
        exit: null,
        meta: null,
        logSize: 0,
      }),
    );
    await startDaemon(home);
    const client = await connect(home);
    const [record] = await client.list();
    expect(record?.exit).toMatchObject({ code: null, signal: "lost" });
  });

  it("quits on its own with no agents and no host", async () => {
    const home = tempHome();
    let stopped = false;
    await startDaemon(home, {
      idleExitMs: 50,
      onStopped: () => (stopped = true),
    });
    const client = await connect(home);
    await new Promise((r) => setTimeout(r, 120));
    // A host is connected: it stays.
    expect(stopped).toBe(false);
    client.close();
    await until(() => stopped);
    expect(fs.existsSync(agentdSocketPath(home))).toBe(false);
  });

  it("refuses a second daemon on the same home", async () => {
    const home = tempHome();
    await startDaemon(home);
    const second = new AgentDaemon({ home, version: "test" });
    await expect(second.start()).rejects.toThrow(/another agent daemon/);
  });
});
