import type { AgentSession } from "../agent/models";
import type { Session } from "../session/models";
import { afterEach, describe, expect, it, vi } from "vitest";
import { appState } from "../../state";
import { callerOf, handoffBlock, MAX_HANDOFF_DEPTH } from "./teammateTools";

const runs = new Map<string, { automationId: string; runId: string }>();
const threads = new Map<string, { teammateId: string; threadId: string }>();
vi.mock("./automationCaller", () => ({
  automationRunForAgent: (id: string | null) => (id && runs.get(id)) || null,
  teammateThreadForAgent: (id: string | null) =>
    (id && threads.get(id)) || null,
}));
vi.mock("../automation/manager", () => ({
  getAutomation: (id: string) =>
    id === "duty" ? { teammate_id: "t-ci" } : { teammate_id: null },
  getAutomationRun: () => null,
}));

function agentIn(agentId: string, kind: Session["kind"]): void {
  appState.sessions.set(`s-${agentId}`, {
    id: `s-${agentId}`,
    kind,
  } as Session);
  appState.agents.set(agentId, {
    agentId,
    sessionId: `s-${agentId}`,
  } as AgentSession);
}

describe("teammate hand-offs", () => {
  it("never comes back round to a teammate already asked", () => {
    expect(handoffBlock(["a", "b"], "a")).toContain("already part");
  });

  it("stops at the depth limit", () => {
    const chain = Array.from({ length: MAX_HANDOFF_DEPTH }, (_, i) => `t${i}`);

    expect(handoffBlock(chain, "new")).toContain("deep");
    expect(handoffBlock(chain.slice(1), "new")).toBeNull();
  });
});

describe("who may ask", () => {
  afterEach(() => {
    for (const id of [
      "a-session",
      "a-assistant",
      "a-run",
      "a-duty",
      "a-thread",
    ]) {
      appState.agents.delete(id);
      appState.sessions.delete(`s-${id}`);
    }
    runs.clear();
    threads.clear();
  });

  it("lets a session agent ask, starting a chain of its own", () => {
    agentIn("a-session", "worktree");

    expect(callerOf("a-session")).toEqual({
      asker: "session",
      teammateId: null,
      chain: [],
      threadKey: "agent:a-session",
    });
  });

  it("lets the Assistant ask", () => {
    agentIn("a-assistant", "assistant");

    expect(callerOf("a-assistant")?.asker).toBe("assistant");
  });

  it("lets a teammate ask from its conversation and from its duty runs", () => {
    threads.set("a-thread", { teammateId: "t-rev", threadId: "th" });
    runs.set("a-duty", { automationId: "duty", runId: "r1" });

    expect(callerOf("a-thread")).toMatchObject({
      asker: "teammate",
      chain: ["t-rev"],
    });
    expect(callerOf("a-duty")).toMatchObject({
      asker: "teammate",
      chain: ["t-ci"],
    });
  });

  it("refuses an automation run that belongs to no teammate", () => {
    agentIn("a-run", "automation_host");
    runs.set("a-run", { automationId: "background", runId: "r2" });

    expect(callerOf("a-run")).toBeNull();
    expect(callerOf(null)).toBeNull();
  });
});
