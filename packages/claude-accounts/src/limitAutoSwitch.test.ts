import { setTelemetrySink } from "@argus/host-kit";
import type { LimitHandoffAccount } from "@argus/remote-protocol";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { configureClaudeAccounts } from "./config";
import { fakeAgentHost } from "./fakeAgentHost";

const h = vi.hoisted(() => ({
  rows: [] as LimitHandoffAccount[],
  enabled: true,
  handoff: vi.fn(() => Promise.resolve()),
  capture: vi.fn(),
}));

vi.mock("./limitHandoff", () => ({
  limitHandoffAccounts: () => Promise.resolve(h.rows),
}));
vi.mock("./accountSwitch", () => ({ handoffAgentToAccount: h.handoff }));

const host = fakeAgentHost();
const { autoSwitchOnLimit, pickAutoSwitchAccount } =
  await import("./limitAutoSwitch");

function row(id: string, used: number | null): LimitHandoffAccount {
  return {
    account_id: id,
    label: id,
    detail: null,
    usage:
      used === null
        ? null
        : { label: "Session", used_percent: used, resets_at: null },
  } as LimitHandoffAccount;
}

function addAgent(runner = "claude-code"): void {
  host.add({ agentId: "a1", runnerId: runner });
}

describe("limitAutoSwitch", () => {
  beforeAll(() => {
    configureClaudeAccounts({
      agents: {
        ...host,
        limitPolicy: () => ({
          autoContinue: false,
          autoSwitchAccount: h.enabled,
        }),
      },
    });
    setTelemetrySink(h.capture);
  });

  beforeEach(() => {
    host.agentMap.clear();
    h.rows = [];
    h.enabled = true;
    h.handoff.mockClear();
    h.capture.mockClear();
  });

  describe("pickAutoSwitchAccount", () => {
    it("picks the account with the lowest usage", () => {
      const pick = pickAutoSwitchAccount([
        row("work", 60),
        row("spare", 10),
        row("other", 35),
      ]);
      expect(pick?.account_id).toBe("spare");
    });

    it("skips accounts whose usage couldn't be read", () => {
      expect(pickAutoSwitchAccount([row("unknown", null)])).toBeNull();
      expect(
        pickAutoSwitchAccount([row("unknown", null), row("work", 80)])
          ?.account_id,
      ).toBe("work");
    });
  });

  describe("autoSwitchOnLimit", () => {
    it("moves the agent to the least used account", async () => {
      addAgent();
      h.rows = [row("work", 70), row("spare", 5)];
      await autoSwitchOnLimit("a1");
      expect(h.handoff).toHaveBeenCalledWith("a1", "spare", "auto_limit");
      expect(h.capture).toHaveBeenCalledWith("agent_limit_auto_switch", {
        outcome: "switched",
      });
    });

    it("does nothing when the project hasn't turned it on", async () => {
      addAgent();
      h.enabled = false;
      h.rows = [row("spare", 5)];
      await autoSwitchOnLimit("a1");
      expect(h.handoff).not.toHaveBeenCalled();
    });

    it("never switches a runner other than Claude Code", async () => {
      addAgent("codex");
      h.rows = [row("spare", 5)];
      await autoSwitchOnLimit("a1");
      expect(h.handoff).not.toHaveBeenCalled();
    });

    it("reports when no account can take over", async () => {
      addAgent();
      await autoSwitchOnLimit("a1");
      expect(h.handoff).not.toHaveBeenCalled();
      expect(h.capture).toHaveBeenCalledWith("agent_limit_auto_switch", {
        outcome: "no_account",
      });
    });
  });
});
