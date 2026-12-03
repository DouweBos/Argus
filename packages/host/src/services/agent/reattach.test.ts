import type { AgentRecord } from "@argus/agent-runner/agentd/protocol";
import { beforeEach, describe, expect, it, vi } from "vitest";

const records: AgentRecord[] = [];
const signalled: [string, string][] = [];
const forgotten: string[] = [];

vi.mock("@argus/agent-runner/agentd/connection", () => ({
  connectAgentd: async () => ({}),
  listDurableAgents: async () => records,
  signalDurable: (agentId: string, signal: string) =>
    signalled.push([agentId, signal]),
  forgetDurable: (agentId: string) => forgotten.push(agentId),
  attachDurable: async () => {
    throw new Error("not in this test");
  },
  isDurable: () => false,
  setDurableMeta: () => undefined,
  durableOffset: () => null,
  agentMcpEndpoint: () => null,
  noteMcpListening: () => undefined,
}));

const { countBucket, reattachAgents } = await import("./reattach");

function record(over: Partial<AgentRecord>): AgentRecord {
  return {
    agentId: "a",
    pid: process.pid,
    command: "claude",
    args: [],
    cwd: "/tmp",
    protocol: "stream-json",
    startedAt: 1,
    exit: null,
    meta: null,
    logSize: 0,
    ...over,
  };
}

const meta = {
  v: 1,
  runnerId: "claude-code",
  sessionId: "missing",
  repoRoot: "/nowhere",
};

describe("reattachAgents", () => {
  beforeEach(() => {
    records.length = 0;
    signalled.length = 0;
    forgotten.length = 0;
  });

  it("stops a live agent it can't rebuild, and drops dead ones", async () => {
    records.push(
      // Alive, but it never finished its handshake.
      record({ agentId: "young", meta: { ...meta, initialize: null } }),
      // Exited while no host was up, with nothing to rebuild it from.
      record({ agentId: "exited", exit: { code: 1, signal: null, at: 2 } }),
      // The daemon thinks it's running, but its pid is gone.
      record({ agentId: "vanished", pid: 2 ** 22 + 7, meta }),
    );

    await expect(reattachAgents()).resolves.toEqual({
      reattached: 0,
      dead: 2,
      stopped: 1,
    });
    expect(signalled).toEqual([["young", "SIGTERM"]]);
    expect(forgotten).toEqual(["exited", "vanished"]);
  });

  it("buckets counts without identifying anything", () => {
    expect([0, 1, 2, 5, 6, 40].map(countBucket)).toEqual([
      "0",
      "1",
      "2-5",
      "2-5",
      "6+",
      "6+",
    ]);
  });
});
