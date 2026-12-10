import type { AgentConversation } from "@argus/conversation/types";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  busy: false,
  available: true,
  conversations: new Map<string, AgentConversation>(),
  respawn: vi.fn(),
  setModel: vi.fn(),
  recordSwitch: vi.fn(),
  announce: vi.fn(),
  notify: vi.fn(),
  capture: vi.fn(),
  dismiss: vi.fn(),
  endStall: vi.fn(),
}));

function runner(id: string, displayName: string, defaultModel?: string) {
  return {
    id,
    displayName,
    defaultModel: defaultModel ? () => defaultModel : undefined,
    capabilities: () => ({ supportsMcp: true }),
  };
}

const RUNNERS = {
  "claude-code": runner("claude-code", "Claude Code"),
  codex: runner("codex", "Codex", "gpt-5.5"),
} as Record<string, ReturnType<typeof runner>>;

vi.mock("../../llm/registry", () => ({
  getRunnerById: (id: string) => RUNNERS[id] ?? null,
  runnerAvailability: async () =>
    new Map(
      Object.keys(RUNNERS).map((id) => [
        id,
        {
          available: h.available,
          unavailableReason: h.available ? null : "Install it",
        },
      ]),
    ),
}));
vi.mock("../../telemetry/telemetry", () => ({ capture: h.capture }));
vi.mock("../../notifications/notify", () => ({
  broadcastNotification: h.notify,
}));
vi.mock("../busy", () => ({ isAgentBusy: () => h.busy }));
vi.mock("../agentService", () => ({
  respawnAgent: h.respawn,
  setAgentModel: h.setModel,
  telemetryRunner: (r: { id: string }) => r.id,
}));
vi.mock("../conversation/folded", () => ({
  conversationOf: (id: string) => h.conversations.get(id) ?? { messages: [] },
  isInflight: () => false,
  recordRunnerSwitch: h.recordSwitch,
}));
vi.mock("../messageQueue", () => ({ announceQueue: h.announce }));
vi.mock("@argus/claude-accounts/limitResume", () => ({
  dismissLimitResume: h.dismiss,
  endLimitStall: h.endStall,
  isLimitStalled: () => false,
}));

const { appState } = await import("../../../state");
const { switchAgentRunner } = await import("./switchRunner");
const { isRunnerSwitchPending } = await import("./switchPending");

function addAgent(id: string, runnerId: string) {
  appState.agents.set(id, {
    agentId: id,
    sessionId: "s1",
    runner: RUNNERS[runnerId],
    model: "opus",
    effort: "high",
    permissionMode: "auto",
    resumeRef: "thread-1",
    turnsCompleted: 2,
    turnWaiters: [],
    handle: { reachesHttpMcp: () => true },
  } as never);
}

function agent(id: string) {
  return appState.agents.get(id) as unknown as {
    runner: { id: string };
    model: string | null;
    effort: string | null;
    permissionMode: string | null;
    pendingSeed?: string;
    turnWaiters: ((status: string) => void)[];
  };
}

describe("switchAgentRunner", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    appState.agents.clear();
    h.conversations.clear();
    h.busy = false;
    h.available = true;
    addAgent("a1", "claude-code");
    h.conversations.set("a1", {
      messages: [
        {
          id: "u1",
          role: "user",
          textBlocks: ["Add /health"],
          toolCalls: [],
          timestamp: 1,
        },
      ],
    });
    h.respawn.mockResolvedValue(undefined);
  });

  it("moves the same agent to the new runner, seeded, with its mode and a divider", async () => {
    const result = await switchAgentRunner("a1", "codex", null);

    expect(result).toEqual({ deferred: false });
    expect(h.respawn).toHaveBeenCalledWith("a1", { keepModel: true });
    const a = agent("a1");
    expect(a.runner.id).toBe("codex");
    expect(a.model).toBe("gpt-5.5");
    expect(a.effort).toBeNull();
    expect(a.permissionMode).toBe("auto");
    expect(a.pendingSeed).toContain("Add /health");
    expect(a.pendingSeed).toContain("Claude Code");
    expect(h.recordSwitch).toHaveBeenCalledWith("a1", "codex", {
      runner: { from: "Claude Code", to: "Codex" },
      model: { from: "opus", to: "gpt-5.5" },
      effort: { from: "high", to: null },
    });
    expect(h.dismiss).toHaveBeenCalledWith("a1");
    expect(h.announce).toHaveBeenCalledWith("a1");
    expect(h.capture).toHaveBeenCalledWith(
      "agent_runner_switched",
      expect.objectContaining({ deferred: false, seeded: true, success: true }),
    );
  });

  it("takes the picked model on the new runner", async () => {
    await switchAgentRunner("a1", "codex", "gpt-5.5-mini");

    expect(agent("a1").model).toBe("gpt-5.5-mini");
  });

  it("only changes the model on the runner it's already on", async () => {
    const result = await switchAgentRunner("a1", "claude-code", "sonnet");

    expect(result).toEqual({ deferred: false });
    expect(h.setModel).toHaveBeenCalledWith("a1", "sonnet");
    expect(h.respawn).not.toHaveBeenCalled();
  });

  it("waits for the reply in progress, holding the queue until it's done", async () => {
    h.busy = true;
    const result = await switchAgentRunner("a1", "codex", null);

    expect(result).toEqual({ deferred: true });
    expect(h.respawn).not.toHaveBeenCalled();
    expect(isRunnerSwitchPending("a1")).toBe(true);

    h.busy = false;
    for (const waiter of agent("a1").turnWaiters) {
      waiter("idle");
    }
    await vi.waitFor(() => expect(h.respawn).toHaveBeenCalled());
    await vi.waitFor(() => expect(isRunnerSwitchPending("a1")).toBe(false));
    expect(agent("a1").runner.id).toBe("codex");
    expect(h.capture).toHaveBeenCalledWith(
      "agent_runner_switched",
      expect.objectContaining({ deferred: true, success: true }),
    );
  });

  it("refuses a runner that isn't installed", async () => {
    h.available = false;

    await expect(switchAgentRunner("a1", "codex", null)).rejects.toBe(
      "Install it",
    );
    expect(h.respawn).not.toHaveBeenCalled();
  });

  it("leaves no divider on a chat that hasn't started", async () => {
    h.conversations.set("a1", { messages: [] });
    (
      appState.agents.get("a1") as unknown as { turnsCompleted: number }
    ).turnsCompleted = 0;

    await switchAgentRunner("a1", "codex", null);

    expect(h.recordSwitch).toHaveBeenCalledWith("a1", "codex", null);
    expect(agent("a1").pendingSeed).toBeUndefined();
  });
});
