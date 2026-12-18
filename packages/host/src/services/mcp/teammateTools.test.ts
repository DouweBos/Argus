import type { AgentSession } from "../agent/models";
import type { Session } from "../session/models";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { appState } from "../../state";
import {
  callerOf,
  conversationLink,
  handoffBlock,
  MAX_HANDOFF_DEPTH,
  registerTeammateTools,
} from "./teammateTools";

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
  getAutomationRun: (id: string) =>
    id === "followed-run" ? { followed: true } : null,
}));
const ownedSessions = new Map<
  string,
  { runId: string; automation: { teammate_id: string | null } }
>();
vi.mock("../automation/sessionOwner", () => ({
  automationForAgent: (id: string | null) =>
    (id && ownedSessions.get(id)) || null,
}));
vi.mock("../telemetry/telemetry", () => ({ capture: vi.fn() }));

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

describe("the answer's conversation link", () => {
  it("links the conversation the hand-off happened in", () => {
    expect(conversationLink("ci-fixer", "t-ci", "th 1")).toBe(
      "[Conversation with @ci-fixer](argus://teammates/t-ci/threads/th%201)",
    );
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

  it("counts a session a run started as the run's: its teammate's, or no one's", () => {
    agentIn("a-owned", "worktree");
    ownedSessions.set("a-owned", {
      runId: "r3",
      automation: { teammate_id: "t-ci" },
    });
    expect(callerOf("a-owned")).toMatchObject({
      asker: "teammate",
      chain: ["t-ci"],
    });

    ownedSessions.set("a-owned", {
      runId: "r4",
      automation: { teammate_id: null },
    });
    expect(callerOf("a-owned")).toBeNull();
    appState.agents.delete("a-owned");
    appState.sessions.delete("s-a-owned");
    ownedSessions.clear();
  });

  it("refuses an automation run that belongs to no teammate", () => {
    agentIn("a-run", "automation_host");
    runs.set("a-run", { automationId: "background", runId: "r2" });

    expect(callerOf("a-run")).toBeNull();
    expect(callerOf(null)).toBeNull();
  });
});

describe("a session a followed run started", () => {
  afterEach(() => {
    appState.agents.delete("a-followed");
    appState.sessions.delete("s-a-followed");
    ownedSessions.clear();
  });

  it("is refused like the run itself", async () => {
    agentIn("a-followed", "worktree");
    ownedSessions.set("a-followed", {
      runId: "followed-run",
      automation: { teammate_id: "t-ci" },
    });
    const server = new McpServer({ name: "test", version: "1.0.0" });
    registerTeammateTools(server, "a-followed");
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    const client = new Client({ name: "caller", version: "1.0.0" });
    await client.connect(clientSide);

    const result = await client.callTool({
      name: "ask_teammate",
      arguments: { handle: "reviewer", message: "Ship it?" },
    });

    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain("something you follow");
    await client.close();
  });
});
