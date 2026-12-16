import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appState } from "../../state";

vi.mock("../telemetry/telemetry", () => ({ capture: vi.fn() }));
vi.mock("./prompt", () => ({ buildAssistantPrompt: async () => "" }));
vi.mock("../llm/registry", () => ({ getRunnerById: () => null }));
vi.mock("../agent/reattach", () => ({ agentsReattached: async () => {} }));
const startAgent = vi.fn(async (sessionId: string, ...rest: unknown[]) => {
  await new Promise((r) => setTimeout(r, 10));
  const agentId = rest[7] as string;
  appState.agents.set(agentId, { sessionId } as never);

  return { agent_id: agentId, session_id: sessionId, status: "idle" };
});
vi.mock("../agent/agentService", () => ({ startAgent }));

const {
  assistantClient,
  assistantDeviceId,
  noteAssistantMessage,
  openAssistant,
  resetAssistantCache,
  restoreAssistantSession,
  chatDir,
  ASSISTANT_SESSION_ID,
} = await import("./session");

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

  it("waits for a start already registering its agent", async () => {
    let finished = false;
    startAgent.mockImplementationOnce(async (sessionId, ...rest) => {
      const agentId = rest[7] as string;
      appState.agents.set(agentId, { sessionId } as never);
      await new Promise((r) => setTimeout(r, 20));
      finished = true;

      return { agent_id: agentId, session_id: sessionId, status: "idle" };
    });
    const first = openAssistant("mac", "panel");
    await vi.waitFor(() => expect(startAgent).toHaveBeenCalled());

    await openAssistant("mac", "home");

    expect(finished).toBe(true);
    expect(startAgent).toHaveBeenCalledTimes(1);
    await first;
  });

  it("restores the current chat's session for a reattach, not an older one", () => {
    fs.mkdirSync(path.join(home, "assistant"), { recursive: true });
    fs.writeFileSync(
      path.join(home, "assistant", "assistant.json"),
      JSON.stringify({ chat_id: "current", client: "mac" }),
    );

    expect(restoreAssistantSession(chatDir("older"))).toBeNull();
    expect(restoreAssistantSession(chatDir("current"))?.path).toBe(
      chatDir("current"),
    );
    expect(appState.sessions.get(ASSISTANT_SESSION_ID)?.kind).toBe("assistant");
  });

  it("sends navigation to the device that last asked, with its kind", async () => {
    const opened = await openAssistant("ios", "home", "phone-1");
    await openAssistant("mac", "panel", "local-ui");
    await openAssistant("ios", "panel", "phone-2");

    noteAssistantMessage(opened.agent_id, "local-ui");
    expect([assistantDeviceId(), assistantClient()]).toEqual([
      "local-ui",
      "mac",
    ]);
    noteAssistantMessage(opened.agent_id, "phone-1");
    expect([assistantDeviceId(), assistantClient()]).toEqual([
      "phone-1",
      "ios",
    ]);
    noteAssistantMessage("agent-other", "phone-2");
    expect(assistantDeviceId()).toBe("phone-1");
  });
});
