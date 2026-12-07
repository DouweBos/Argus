import type { ClaudeAccount } from "./accounts";
import { setTelemetrySink } from "@argus/host-kit";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { configureClaudeAccounts } from "./config";
import { type FakeAgent, fakeAgentHost } from "./fakeAgentHost";

const h = vi.hoisted(() => ({
  accounts: [] as ClaudeAccount[],
  stalled: true,
  emitted: [] as [string, unknown][],
  capture: vi.fn(),
  forget: vi.fn(),
}));

vi.mock("./accounts", () => ({
  listClaudeAccounts: () => h.accounts,
  getClaudeAccount: (id: string) => h.accounts.find((a) => a.id === id),
  resolveAccountForSession: (s?: { claude_account_id?: string | null }) =>
    s?.claude_account_id ?? "personal",
}));
vi.mock("./limits", () => ({ getAccountLimits: vi.fn() }));
vi.mock("./limitResume", () => ({
  CONTINUE_MESSAGE: "continue",
  forgetLimitResume: h.forget,
  isLimitStalled: () => h.stalled,
  limitResumeAt: () => null,
}));

const host = fakeAgentHost();
const { handoffAgentToAccount } = await import("./accountSwitch");

const sends = (agentId: string) =>
  host.sent.filter(([id]) => id === agentId).map(([, message]) => message);

function account(id: string, over: Partial<ClaudeAccount> = {}): ClaudeAccount {
  return {
    id,
    email: `${id}@example.com`,
    account_type: "claudeai",
    created_at: 0,
    ...over,
  };
}

function addAgent(over: Partial<FakeAgent> = {}): FakeAgent {
  return host.add({
    agentId: "a1",
    accountId: "personal",
    hasHistory: true,
    resumeRef: "claude-1",
    ...over,
  });
}

describe("handoffAgentToAccount", () => {
  beforeAll(() => {
    configureClaudeAccounts({
      agents: host,
      emit: (channel, payload) => h.emitted.push([channel, payload]),
    });
    setTelemetrySink(h.capture);
  });

  beforeEach(() => {
    host.agentMap.clear();
    host.pins.clear();
    host.pins.set("s1", "personal");
    host.respawns.length = 0;
    host.sent.length = 0;
    h.accounts = [account("personal"), account("work")];
    h.stalled = true;
    h.emitted.length = 0;
    h.capture.mockClear();
    h.forget.mockClear();
    // A respawn spawns on whatever the session is pinned to.
    host.onRespawn = async (agent) => {
      agent.accountId = host.pins.get(agent.sessionId) ?? null;
    };
  });

  it("resumes the chat on the picked account and continues it", async () => {
    h.accounts = [account("personal"), account("work", { label: "Work" })];
    addAgent();

    await handoffAgentToAccount("a1", "work");

    expect(host.pins.get("s1")).toBe("work");
    expect(host.respawns).toEqual([["a1", { resumeRef: "claude-1" }]]);
    expect(sends("a1")).toEqual(["continue"]);
    expect(h.emitted).toContainEqual([
      "agent:remote-message:a1",
      { message: "continue", author: "Argus" },
    ]);
    expect(h.emitted).toContainEqual([
      "agent:note:a1",
      { text: "Switched to the Work account", kind: "account" },
    ]);
    expect(h.forget).toHaveBeenCalledWith("a1");
    expect(h.capture).toHaveBeenCalledWith("agent_account_switched", {
      had_history: true,
      queued: false,
      after_limit: true,
      source: "limit_card",
      success: true,
    });
  });

  it("refuses an account that can't take over", async () => {
    addAgent();
    h.accounts = [account("personal"), account("work", { rate_limited: true })];

    await expect(handoffAgentToAccount("a1", "work")).rejects.toMatch(
      /can't take over/,
    );
    await expect(handoffAgentToAccount("a1", "personal")).rejects.toMatch(
      /can't take over/,
    );
    expect(host.respawns).toEqual([]);
  });

  it("refuses once the stall is over", async () => {
    addAgent();
    h.stalled = false;

    await expect(handoffAgentToAccount("a1", "work")).rejects.toMatch(
      /usage limit/,
    );
    expect(host.respawns).toEqual([]);
  });

  it("refuses while the agent is working instead of queueing", async () => {
    addAgent({ status: "running", busy: true });

    await expect(handoffAgentToAccount("a1", "work")).rejects.toMatch(
      /still working/,
    );
    expect(host.pins.get("s1")).toBe("personal");
  });

  it("sends nothing when the agent couldn't move", async () => {
    addAgent();
    host.onRespawn = () => Promise.reject("spawn failed");

    await expect(handoffAgentToAccount("a1", "work")).rejects.toBe(
      "spawn failed",
    );
    expect(host.sent).toEqual([]);
    expect(host.pins.get("s1")).toBe("personal");
  });

  describe("with children", () => {
    function addChild(id: string, parent: string, sessionId: string): void {
      host.pins.set(sessionId, "personal");
      addAgent({ agentId: id, sessionId, parentAgentId: parent });
    }

    beforeEach(() => {
      addAgent();
      addChild("c1", "a1", "s2");
      addChild("g1", "c1", "s3");
    });

    it("moves the stalled children and theirs along when asked", async () => {
      await handoffAgentToAccount("a1", "work", "limit_card", true);

      for (const [agent, session] of [
        ["c1", "s2"],
        ["g1", "s3"],
      ]) {
        expect(host.pins.get(session)).toBe("work");
        expect(sends(agent)).toEqual(["continue"]);
      }
      expect(h.capture).toHaveBeenCalledWith(
        "agent_account_switched",
        expect.objectContaining({ source: "limit_card_child", success: true }),
      );
    });

    it("leaves the children alone unless asked", async () => {
      await handoffAgentToAccount("a1", "work");

      expect(host.pins.get("s2")).toBe("personal");
      expect(host.sent).toHaveLength(1);
    });

    it("keeps the parent's move when a child fails", async () => {
      host.onRespawn = async (agent) => {
        if (agent.agentId === "c1") {
          throw "spawn failed";
        }
        agent.accountId = host.pins.get(agent.sessionId) ?? null;
      };

      await handoffAgentToAccount("a1", "work", "limit_card", true);

      expect(host.agentMap.get("a1")!.accountId).toBe("work");
      expect(host.agentMap.get("g1")!.accountId).toBe("work");
      expect(host.pins.get("s2")).toBe("personal");
    });
  });
});
