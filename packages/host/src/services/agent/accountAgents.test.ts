import type * as LifecycleModule from "./lifecycle";
import type { AgentSession } from "./models";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@argus/claude-accounts/accounts", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  resolveAccountForSession: (s: { claude_account_id?: string | null }) =>
    s?.claude_account_id ?? "default",
}));
vi.mock("@argus/conversation/live", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  liveConversation: () => ({ sessionId: "claude-1" }),
}));
vi.mock("./lifecycle", async (importOriginal) => {
  const actual = await importOriginal<typeof LifecycleModule>();

  return { ...actual, respawnAgent: vi.fn(actual.respawnAgent) };
});

const pins: (string | null)[] = [];
vi.mock("../session/sessionOps", () => ({
  setSessionClaudeAccount: (id: string, accountId: string | null) => {
    pins.push(accountId);
    appState.sessions.get(id)!.claude_account_id = accountId;
  },
}));

// Loading the agent service hands the account policies these agents.
await import("./agentService");
const { switchSessionClaudeAccount } = await import("@argus/claude-accounts");
const { appState } = await import("../../state");
const { respawnAgent } = await import("./lifecycle");

const respawn = vi.mocked(respawnAgent);
const kill = vi.fn<() => Promise<void>>();

function addAgent(over: Partial<AgentSession> = {}): AgentSession {
  const agent = {
    agentId: "a1",
    sessionId: "s1",
    status: "idle",
    runner: { id: "claude-code" },
    turnsCompleted: 0,
    inflightPrompts: 0,
    accountId: "personal",
    model: "claude-opus-5-5",
    turnWaiters: [],
    exitWaiters: [],
    handle: { kill, cleanup: () => {} },
    ...over,
  } as unknown as AgentSession;
  appState.agents.set("a1", agent);

  return agent;
}

describe("the host's agents under the account policies", () => {
  beforeEach(() => {
    appState.agents.clear();
    appState.sessions.clear();
    appState.agentPendingPermissions.clear();
    // No worktree path, so the respawn's spawn fails the way a real one can.
    appState.sessions.set("s1", {
      id: "s1",
      claude_account_id: "personal",
    } as never);
    pins.length = 0;
    kill.mockReset().mockResolvedValue();
    respawn.mockClear();
  });

  it("restarts a fresh agent on the picked account, keeping its model", async () => {
    const agent = addAgent();

    await expect(
      switchSessionClaudeAccount("s1", "default", "a1"),
    ).rejects.toMatch(/still initializing/);

    expect(respawn).toHaveBeenCalledWith("a1", {
      keepModel: true,
      resumeRef: undefined,
    });
    expect(kill).toHaveBeenCalled();
    expect(agent.model).toBe("claude-opus-5-5");
    // Its old child is gone, so it can't keep looking alive.
    expect(agent.status).toBe("error");
    // The failed move restores the pin it replaced.
    expect(pins).toEqual(["default", "personal"]);
  });

  it("resumes an agent with history from its Claude session", async () => {
    addAgent({ turnsCompleted: 2 });
    respawn.mockResolvedValueOnce(undefined as never);

    await switchSessionClaudeAccount("s1", "default", "a1");

    expect(respawn).toHaveBeenCalledWith("a1", {
      keepModel: true,
      resumeRef: "claude-1",
    });
  });

  it("drops the session's warm spare, which runs on the old account", async () => {
    const { fillSpare, hasSpare } = await import("./spares");
    const spare = { ...addAgent(), agentId: "warm" } as AgentSession;
    appState.agents.clear();
    spare.handle.on = () => {};
    await fillSpare("s1", async () => ({ agent: spare, configStamp: "x" }));

    await switchSessionClaudeAccount("s1", "work");

    expect(hasSpare("s1")).toBe(false);
    expect(kill).toHaveBeenCalled();
  });

  it("treats an agent waiting on a permission as busy", async () => {
    addAgent({ turnsCompleted: 1 });
    appState.agentPendingPermissions.set("a1", new Map([["t1", {} as never]]));

    await switchSessionClaudeAccount("s1", "default", "a1");

    expect(respawn).not.toHaveBeenCalled();
    await switchSessionClaudeAccount("s1", "personal", "a1");
  });
});
