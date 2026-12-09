import type * as Sources from "./sources";
import type * as HostKit from "@argus/host-kit";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const cli = vi.hoisted(() => ({
  installed: "0.46.0",
  latest: "0.48.1",
  updates: [] as string[][],
}));
const captured = vi.hoisted(() => [] as { name: string; props: unknown }[]);

vi.mock("@argus/host-kit", async (orig) => ({
  ...(await orig<typeof HostKit>()),
  resolveExecutable: async (bin: string) => `/opt/homebrew/bin/${bin}`,
  resetCliResolution: () => {},
  execFileCli: async (_cmd: string, args: string[]) => {
    if (args[0] === "upgrade") {
      cli.updates.push(args);
      cli.installed = cli.latest;
    }

    return { stdout: "", stderr: "" };
  },
}));
vi.mock("./catalog", () => ({
  updatableRunners: () => [
    {
      id: "codex",
      displayName: "Codex",
      bin: "codex",
      npmPackage: "@openai/codex",
      selfUpdates: false,
    },
  ],
}));
vi.mock("./sources", async (orig) => ({
  ...(await orig<typeof Sources>()),
  installedVersion: async () => cli.installed,
  latestVersion: async () => cli.latest,
}));
vi.mock("node:fs", async (orig) => {
  const real = (await orig<{ default: typeof fs }>()).default;
  const patched = {
    ...real,
    promises: {
      ...real.promises,
      realpath: async () => "/opt/homebrew/Caskroom/codex/0.46.0/codex",
    },
  };

  return { ...patched, default: patched };
});
vi.mock("../telemetry/telemetry", () => ({
  capture: (name: string, props: unknown) => captured.push({ name, props }),
}));
vi.mock("@argus/host/bus", () => ({ emitHostEvent: () => {} }));

const { appState } = await import("../../state");
const service = await import("./service");

let home: string;

async function settle(): Promise<void> {
  await vi.waitFor(() => {
    const row = service.runnerUpdatesState().updates[0];
    expect(row?.status).not.toBe("updating");
  });
}

describe("runner updates", () => {
  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "runner-updates-"));
    process.env.ARGUS_HOME = home;
    cli.installed = "0.46.0";
    cli.latest = "0.48.1";
    cli.updates.length = 0;
    captured.length = 0;
    service.__test.reset();
    appState.agents.clear();
  });

  afterEach(() => {
    delete process.env.ARGUS_HOME;
    fs.rmSync(home, { recursive: true, force: true });
  });

  it("finds an outdated runner through the channel it came from", async () => {
    const state = await service.checkRunnerUpdates();
    expect(state.updates).toMatchObject([
      {
        runnerId: "codex",
        installedVersion: "0.46.0",
        latestVersion: "0.48.1",
        method: "homebrew",
        status: "available",
      },
    ]);
    expect(captured).toContainEqual({
      name: "runner_update_available",
      props: { runner: "codex", method: "homebrew" },
    });
  });

  it("keeps a dismissed version hidden until a newer one comes out", async () => {
    await service.checkRunnerUpdates();
    expect(service.dismissRunnerUpdate("codex").updates).toEqual([]);
    expect((await service.checkRunnerUpdates()).updates).toEqual([]);

    cli.latest = "0.49.0";
    expect((await service.checkRunnerUpdates()).updates).toMatchObject([
      { latestVersion: "0.49.0", status: "available" },
    ]);
  });

  it("updates with the installer's own updater and re-checks the version", async () => {
    await service.checkRunnerUpdates();
    await service.startRunnerUpdate("codex");
    await settle();
    expect(cli.updates).toEqual([["upgrade", "--cask", "codex"]]);
    expect(service.runnerUpdatesState().updates[0]).toMatchObject({
      status: "updated",
      installedVersion: "0.48.1",
    });
    expect(captured.find((c) => c.name === "runner_updated")?.props).toEqual(
      expect.objectContaining({ runner: "codex", success: true }),
    );
  });

  it("waits for an agent mid-turn on that runner", async () => {
    appState.agents.set("a1", {
      runner: { id: "codex" },
      status: "running",
      inflightPrompts: 0,
      agentId: "a1",
    } as never);
    await service.checkRunnerUpdates();
    await service.startRunnerUpdate("codex");
    expect(service.runnerUpdatesState().updates[0]).toMatchObject({
      status: "updating",
      step: "waiting",
      busyAgents: 1,
    });
    expect(cli.updates).toEqual([]);
  });
});
