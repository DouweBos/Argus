import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appState } from "../../state";

vi.mock("../telemetry/telemetry", () => ({ capture: vi.fn() }));
vi.mock("./prompt", () => ({ buildAssistantPrompt: async () => "" }));
vi.mock("../llm/registry", () => ({ getRunnerById: () => null }));
const startAgent = vi.fn(async (sessionId: string, ...rest: unknown[]) => {
  await new Promise((r) => setTimeout(r, 10));
  const agentId = rest[7] as string;
  appState.agents.set(agentId, { sessionId } as never);

  return { agent_id: agentId, session_id: sessionId, status: "idle" };
});
vi.mock("../agent/agentService", () => ({ startAgent }));

const { openAssistant, resetAssistantCache, ASSISTANT_SESSION_ID } =
  await import("./session");

let home: string;

describe("openAssistant", () => {
  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "assistant-session-"));
    process.env.ARGUS_HOME = home;
    resetAssistantCache();
    startAgent.mockClear();
  });

  afterEach(() => {
    for (const id of [...appState.agents.keys()]) {
      if (id.startsWith("assistant-")) {
        appState.agents.delete(id);
      }
    }
    appState.sessions.delete(ASSISTANT_SESSION_ID);
    delete process.env.ARGUS_HOME;
    fs.rmSync(home, { recursive: true, force: true });
  });

  it("starts one agent when opened twice at once", async () => {
    const [a, b] = await Promise.all([
      openAssistant("mac", "panel"),
      openAssistant("mac", "home"),
    ]);

    expect(startAgent).toHaveBeenCalledTimes(1);
    expect(a.agent_id).toBe(b.agent_id);
  });
});
