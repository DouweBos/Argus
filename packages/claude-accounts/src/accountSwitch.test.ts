import { setTelemetrySink } from "@argus/host-kit";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { configureClaudeAccounts } from "./config";
import { type FakeAgent, fakeAgentHost } from "./fakeAgentHost";

const { capture, emitted, forgetLimitResume, limitResumeAt } = vi.hoisted(
  () => ({
    capture: vi.fn(),
    emitted: [] as [string, unknown][],
    forgetLimitResume: vi.fn(),
    limitResumeAt: vi.fn<() => number | null>(),
  }),
);

vi.mock("./accounts", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  resolveAccountForSession: (s: { claude_account_id?: string | null }) =>
    s?.claude_account_id ?? "default",
  getClaudeAccount: () => undefined,
}));
vi.mock("./limitResume", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  forgetLimitResume,
  limitResumeAt,
}));

const host = fakeAgentHost();
const { switchSessionClaudeAccount } = await import("./accountSwitch");

const pins = () => host.pinCalls.map(([, id]) => id);

function addAgent(over: Partial<FakeAgent> = {}): FakeAgent {
  return host.add({
    agentId: "a1",
    accountId: "personal",
    resumeRef: "claude-1",
    ...over,
  });
}

/** Bring a busy agent to idle the way the stream does. */
async function goIdle(): Promise<void> {
  host.endTurn("a1");
  await new Promise((r) => setTimeout(r, 0));
}

describe("switchSessionClaudeAccount", () => {
  beforeAll(() => {
    configureClaudeAccounts({
      agents: host,
      emit: (channel, payload) => emitted.push([channel, payload]),
    });
    setTelemetrySink(capture);
  });

  beforeEach(() => {
    host.agentMap.clear();
    host.pins.clear();
    host.pins.set("s1", "personal");
    host.pinCalls.length = 0;
    host.respawns.length = 0;
    host.onRespawn = async (agent) => {
      agent.accountId = host.pins.get(agent.sessionId) ?? "default";
    };
    capture.mockClear();
    emitted.length = 0;
    forgetLimitResume.mockClear();
    limitResumeAt.mockReset().mockReturnValue(null);
  });

  it("restarts a fresh agent on the picked account without a resume", async () => {
    addAgent();

    await switchSessionClaudeAccount("s1", "default", "a1");

    expect(host.respawns).toEqual([["a1", { resumeRef: undefined }]]);
    expect(host.pinCalls).toEqual([["s1", "default", "pin"]]);
  });

  it("restores the old pin when the restart fails", async () => {
    addAgent();
    host.onRespawn = () => Promise.reject("still initializing");

    await expect(
      switchSessionClaudeAccount("s1", "default", "a1"),
    ).rejects.toBe("still initializing");

    expect(host.pinCalls).toEqual([
      ["s1", "default", "pin"],
      ["s1", "personal", "rollback"],
    ]);
    expect(capture).toHaveBeenCalledWith(
      "agent_account_switched",
      expect.objectContaining({ success: false }),
    );
    expect(forgetLimitResume).not.toHaveBeenCalled();
  });

  it("resumes an agent with history on the new account", async () => {
    addAgent({ hasHistory: true });

    await switchSessionClaudeAccount("s1", "default", "a1");

    expect(pins()).toEqual(["default"]);
    expect(host.respawns).toEqual([["a1", { resumeRef: "claude-1" }]]);
    expect(capture).toHaveBeenCalledWith("agent_account_switched", {
      had_history: true,
      queued: false,
      after_limit: false,
      source: "picker",
      success: true,
    });
    // The respawn's statuses are suppressed, so clients learn the account from this.
    expect(emitted).toContainEqual(["agent:account:a1", "default"]);
  });

  it("leaves an agent whose conversation can't be resumed", async () => {
    addAgent({ hasHistory: true, resumeRef: null });

    await switchSessionClaudeAccount("s1", "default", "a1");

    expect(pins()).toEqual(["default"]);
    expect(host.respawns).toEqual([]);
  });

  it("waits for a busy agent's turn to end, then moves it", async () => {
    addAgent({ status: "running", busy: true, hasHistory: true });

    await switchSessionClaudeAccount("s1", "default", "a1");

    expect(pins()).toEqual(["default"]);
    expect(host.respawns).toEqual([]);

    await goIdle();

    expect(host.respawns).toEqual([["a1", { resumeRef: "claude-1" }]]);
    expect(capture).toHaveBeenCalledWith(
      "agent_account_switched",
      expect.objectContaining({ queued: true, success: true }),
    );
  });

  it("applies only the latest pick queued behind a turn", async () => {
    const agent = addAgent({ status: "running", busy: true, hasHistory: true });
    host.onRespawn = () => Promise.reject("spawn failed");

    await switchSessionClaudeAccount("s1", "default", "a1");
    await switchSessionClaudeAccount("s1", "work", "a1");
    expect(agent.turnEnds).toHaveLength(1);

    await goIdle();

    expect(host.respawns).toHaveLength(1);
    // The failed move rolls back to the pin from before the first pick.
    expect(pins()).toEqual(["default", "work", "personal"]);
  });

  it("drops a queued move when the agent's own account is picked again", async () => {
    addAgent({ status: "running", busy: true, hasHistory: true });

    await switchSessionClaudeAccount("s1", "default", "a1");
    await switchSessionClaudeAccount("s1", "personal", "a1");
    await goIdle();

    expect(host.respawns).toEqual([]);
  });

  it("cancels a pending limit auto-continue once moved", async () => {
    addAgent({ hasHistory: true });
    limitResumeAt.mockReturnValue(Date.now() + 60_000);

    await switchSessionClaudeAccount("s1", "default", "a1");

    expect(forgetLimitResume).toHaveBeenCalledWith("a1");
    expect(capture).toHaveBeenCalledWith(
      "agent_account_switched",
      expect.objectContaining({ after_limit: true, success: true }),
    );
  });

  it("doesn't restart an agent already on the account", async () => {
    addAgent({ accountId: "default" });

    await switchSessionClaudeAccount("s1", "default", "a1");

    expect(host.respawns).toEqual([]);
  });

  it("only pins when no agent is named", async () => {
    addAgent();

    await switchSessionClaudeAccount("s1", "default");

    expect(pins()).toEqual(["default"]);
    expect(host.respawns).toEqual([]);
  });
});
