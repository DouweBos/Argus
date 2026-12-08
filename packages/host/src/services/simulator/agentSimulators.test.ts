import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appState } from "../../state";

const deleted: string[] = [];
vi.mock("./machineSource", () => ({
  localDeviceSource: {
    close: vi.fn(async () => undefined),
    delete: vi.fn(async (udid: string) => {
      deleted.push(udid);
    }),
  },
}));
vi.mock("../telemetry/telemetry", () => ({ capture: vi.fn() }));
vi.mock("./iosCapture", () => ({ disconnectSimulator: vi.fn() }));
vi.mock("./simulatorList", () => ({ listSimulators: vi.fn(async () => []) }));

const {
  createsSimulator,
  deleteSessionSimulators,
  observeSimulatorCreation,
  setAgentSimulatorDeps,
} = await import("./agentSimulators");
const { loadCreatedSimulators, recordCreatedSimulator } =
  await import("./createdSimulators");

const toolUse = (id: string, command: string) =>
  JSON.stringify({
    type: "assistant",
    message: {
      content: [{ type: "tool_use", id, name: "Bash", input: { command } }],
    },
  });
const toolResult = (id: string, content: string) =>
  JSON.stringify({
    type: "user",
    message: { content: [{ type: "tool_result", tool_use_id: id, content }] },
  });

describe.skipIf(process.platform !== "darwin")("agent simulators", () => {
  let devices: { udid: string; name: string; born: number }[];

  beforeEach(() => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "argus-sims-"));
    vi.stubEnv("ARGUS_HOME", tmp);
    deleted.length = 0;
    devices = [{ udid: "MINE", name: "My iPhone", born: 0 }];
    setAgentSimulatorDeps({
      list: async () => devices,
      bornAt: (udid) => devices.find((d) => d.udid === udid)?.born ?? null,
      now: () => 10_000,
    });
    appState.sessions.set("s1", {
      id: "s1",
      kind: "worktree",
      repo_root: "/repo",
    } as never);
  });

  afterEach(() => {
    appState.sessions.clear();
    appState.agents.clear();
    vi.unstubAllEnvs();
  });

  it("knows which commands create a simulator", () => {
    expect(
      createsSimulator(
        'conductor start-device --platform ios --device-type "iPhone 17" --name wt-lobby-iphone',
      ),
    ).toBe(true);
    expect(createsSimulator("xcrun simctl create x com.apple.y")).toBe(true);
    expect(createsSimulator("conductor tap-on Login")).toBe(false);
    expect(createsSimulator("xcrun simctl list")).toBe(false);
  });

  it("records a simulator the command named and made, not the user's", async () => {
    observeSimulatorCreation(
      "a1",
      "s1",
      toolUse("t1", "conductor start-device --name wt-lobby-iphone"),
    );
    devices.push(
      { udid: "NEW", name: "wt-lobby-iphone", born: 11_000 },
      { udid: "OTHER", name: "someone-else", born: 11_000 },
    );
    await observeSimulatorCreation("a1", "s1", toolResult("t1", "Booted"));

    expect(loadCreatedSimulators()).toEqual([
      expect.objectContaining({ udid: "NEW", session_id: "s1" }),
    ]);
  });

  it("ignores an existing simulator the command only booted", async () => {
    observeSimulatorCreation(
      "a1",
      "s1",
      toolUse("t2", 'conductor start-device --device-name "My iPhone"'),
    );
    await observeSimulatorCreation("a1", "s1", toolResult("t2", "MINE"));

    expect(loadCreatedSimulators()).toEqual([]);
  });

  it("deletes only the session's own simulators", async () => {
    recordCreatedSimulator({
      udid: "A",
      name: "a",
      repo_root: "/repo",
      created_at: 1,
      session_id: "s1",
    });
    recordCreatedSimulator({
      udid: "B",
      name: "b",
      repo_root: "/repo",
      created_at: 1,
      session_id: "s2",
    });
    recordCreatedSimulator({
      udid: "POOL",
      name: "pool",
      repo_root: "/repo",
      created_at: 1,
    });

    await expect(deleteSessionSimulators("s1", "deleted")).resolves.toBe(1);
    expect(deleted).toEqual(["A"]);
    expect(loadCreatedSimulators().map((s) => s.udid)).toEqual(["B", "POOL"]);
  });

  it("leaves one another session's agent holds", async () => {
    recordCreatedSimulator({
      udid: "A",
      name: "a",
      repo_root: "/repo",
      created_at: 1,
      session_id: "s1",
    });
    appState.agents.set("other", {
      agentId: "other",
      sessionId: "s2",
      status: "idle",
      profile: { devices: [{ platform: "ios", id: "A", name: "a" }] },
    } as never);

    await expect(deleteSessionSimulators("s1", "deleted")).resolves.toBe(0);
    expect(deleted).toEqual([]);
  });
});
