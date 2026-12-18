import type { ClaudeAccount } from "./accounts";
import { setTelemetrySink } from "@argus/host-kit";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { configureClaudeAccounts } from "./config";
import { fakeAgentHost } from "./fakeAgentHost";

const h = vi.hoisted(() => ({
  accounts: [] as ClaudeAccount[],
  emitted: [] as [string, unknown][],
  capture: vi.fn(),
}));

vi.mock("./accounts", () => ({
  listClaudeAccounts: () => h.accounts,
  getClaudeAccount: (id: string) => h.accounts.find((a) => a.id === id),
  resolveAccountForSession: (s?: { claude_account_id?: string | null }) =>
    s?.claude_account_id ?? "personal",
}));
vi.mock("./limits", () => ({ getAccountLimits: vi.fn(async () => null) }));
vi.mock("./limitResume", () => ({
  CONTINUE_MESSAGE: "continue",
  endLimitStall: vi.fn(),
  forgetLimitResume: vi.fn(),
  isLimitStalled: () => false,
  limitResumeAt: () => null,
}));

const host = fakeAgentHost();
const stall = await import("./authStall");
const { continueAfterSignIn, handoffAgentToAccount } =
  await import("./accountSwitch");
const { limitHandoffAccounts } = await import("./limitHandoff");

function account(id: string, over: Partial<ClaudeAccount> = {}): ClaudeAccount {
  return {
    id,
    email: `${id}@example.com`,
    account_type: "claudeai",
    created_at: 0,
    ...over,
  };
}

/** A turn refused for the sign-in, the way the host reports it. */
function refuse(agentId: string): boolean {
  stall.noteAuthFailure(agentId);

  return stall.onAuthTurnResult(agentId);
}

describe("signed-out stall", () => {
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
    h.accounts = [
      account("personal", { needs_reauth: true }),
      account("work"),
      account("spent", { needs_reauth: true }),
    ];
    h.emitted.length = 0;
    h.capture.mockClear();
    stall.forgetAuthStall("a1");
    host.onRespawn = async (agent) => {
      agent.accountId = host.pins.get(agent.sessionId) ?? null;
    };
    host.add({
      agentId: "a1",
      accountId: "personal",
      hasHistory: true,
      resumeRef: "claude-1",
    });
  });

  it("starts on a refused turn and ends on one that gets through", () => {
    expect(refuse("a1")).toBe(true);
    expect(stall.isAuthStalled("a1")).toBe(true);
    expect(h.emitted).toContainEqual(["agent:auth-stall:a1", true]);
    // Refused again: still the same stall, not a new one.
    expect(refuse("a1")).toBe(false);

    expect(stall.onAuthTurnResult("a1")).toBe(false);
    expect(stall.isAuthStalled("a1")).toBe(false);
    expect(h.emitted).toContainEqual(["agent:auth-stall:a1", false]);
  });

  it("offers the other signed-in accounts, never a signed-out one", async () => {
    await expect(limitHandoffAccounts("a1")).resolves.toEqual([]);
    refuse("a1");

    const rows = await limitHandoffAccounts("a1");
    expect(rows.map((r) => r.account_id)).toEqual(["work"]);
  });

  it("moves to another account, continues and drops the card", async () => {
    refuse("a1");

    await handoffAgentToAccount("a1", "work", "signed_out_card");
    expect(host.agentMap.get("a1")?.accountId).toBe("work");
    expect(host.sent).toContainEqual(["a1", "continue"]);
    expect(stall.isAuthStalled("a1")).toBe(false);
    expect(h.capture).toHaveBeenCalledWith(
      "agent_account_switched",
      expect.objectContaining({ source: "signed_out_card", success: true }),
    );
  });

  it("picks the chat up in a fresh process once its account signs in again", async () => {
    refuse("a1");

    await continueAfterSignIn("work");
    expect(host.respawns).toEqual([]);

    await continueAfterSignIn("personal");
    expect(host.respawns).toEqual([["a1", { resumeRef: "claude-1" }]]);
    expect(host.sent).toContainEqual(["a1", "continue"]);
    expect(stall.isAuthStalled("a1")).toBe(false);
    expect(h.capture).toHaveBeenCalledWith("agent_signed_in_continued", {
      success: true,
    });
  });
});
