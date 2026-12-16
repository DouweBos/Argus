import type { AgentSession } from "../agent/models";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appState } from "../../state";

const startAgent = vi.fn(async (sessionId: string, ...rest: unknown[]) => {
  const agentId = rest[7] as string;
  appState.agents.set(agentId, { agentId, sessionId } as AgentSession);

  return {
    agent_id: agentId,
    session_id: sessionId,
    status: "idle",
    parent_agent_id: null,
    created_at: 0,
    model: null,
  };
});
const stopAgent = vi.fn(async (agentId: string) => {
  appState.agents.delete(agentId);
});
vi.mock("../agent/agentService", () => ({
  startAgent: (...args: unknown[]) =>
    startAgent(...(args as [string, ...unknown[]])),
  stopAgent: (agentId: string) => stopAgent(agentId),
}));

const transcriptRef = vi.fn(
  async (_cwd: string): Promise<string | null> => null,
);
vi.mock("../llm/registry", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getRunnerById: () => ({ latestTranscriptRef: transcriptRef }),
}));
vi.mock("../mcp/projects", () => ({ ensureRepoRegistered: vi.fn() }));

const { resetAutomationCache } = await import("../automation/manager");
const { automationSessionAutonomy, automationDisallowedTools } =
  await import("../automation/shellGuard");
const { memoryOwnerForAgent } = await import("../mcp/automationCaller");
const { automationWorkBlock } = await import("../mcp/automationGuards");
const { createTeammate, listTeammates } = await import("./manager");
const { resetTeammateCache } = await import("./registry");
const {
  archiveThread,
  deleteTeammateWithThreads,
  listThreads,
  openThread,
  resetThreadCache,
  noteLastMessage,
  titleThread,
} = await import("./threads");
const { noteThreadMessage, teammateThreadForSession } =
  await import("./threadSessions");

const { seedLive } = await import("@argus/conversation/live");

function seedConversation(agentId: string, ask: string, answer: string) {
  const message = (role: "assistant" | "user", text: string) => ({
    id: crypto.randomUUID(),
    role,
    textBlocks: [text],
    toolCalls: [],
    timestamp: 0,
  });
  seedLive(agentId, {
    messages: [message("user", ask), message("assistant", answer)],
  } as unknown as Parameters<typeof seedLive>[1]);
}

let home: string;
let previousHome: string | undefined;

describe("teammate conversations", () => {
  beforeEach(() => {
    previousHome = process.env.ARGUS_HOME;
    home = fs.mkdtempSync(path.join(os.tmpdir(), "argus-threads-"));
    process.env.ARGUS_HOME = home;
    resetAutomationCache();
    resetTeammateCache();
    resetThreadCache();
    appState.agents.clear();
    appState.sessions.clear();
    vi.clearAllMocks();
  });

  afterEach(() => {
    if (previousHome === undefined) {
      delete process.env.ARGUS_HOME;
    } else {
      process.env.ARGUS_HOME = previousHome;
    }
    fs.rmSync(home, { force: true, recursive: true });
  });

  it("opens the newest thread again rather than a new one", async () => {
    const teammate = createTeammate({ name: "Fixer" });
    const first = await openThread(teammate.id);
    const again = await openThread(teammate.id);
    const fresh = await openThread(teammate.id, { fresh: true });

    expect(again.thread.id).toBe(first.thread.id);
    expect(fresh.thread.id).not.toBe(first.thread.id);
    expect(listThreads(teammate.id)).toHaveLength(2);
    expect(startAgent).toHaveBeenCalledTimes(2);
  });

  it("titles a thread in plain text, cleaning one stored before", async () => {
    const teammate = createTeammate({ name: "Fixer" });
    const { thread } = await openThread(teammate.id);
    titleThread(
      thread.id,
      "**Filed** [ENGAGE-405](argus://issues/ENGAGE-405) for `pnpm lint`",
    );

    expect(listThreads(teammate.id)[0]?.title).toBe(
      "Filed ENGAGE-405 for pnpm lint",
    );

    const file = path.join(home, "teammate-threads.json");
    const raw = fs.readFileSync(file, "utf8");
    fs.writeFileSync(
      file,
      raw.replace("Filed ENGAGE-405 for pnpm lint", "**Old** _title_"),
    );
    resetThreadCache();

    expect(listThreads(teammate.id)[0]?.title).toBe("Old title");
  });

  it("starts the agent once when the conversation is opened twice at once", async () => {
    const teammate = createTeammate({ name: "Fixer" });
    const first = await openThread(teammate.id);
    appState.agents.clear();
    startAgent.mockClear();

    const [a, b] = await Promise.all([
      openThread(teammate.id, { threadId: first.thread.id }),
      openThread(teammate.id, { threadId: first.thread.id }),
    ]);

    expect(a.agent_id).toBe(b.agent_id);
    expect(startAgent).toHaveBeenCalledTimes(1);
  });

  it("keeps one main chat that Slack and Linear conversations don't take over", async () => {
    const teammate = createTeammate({ name: "Fixer" });
    const main = await openThread(teammate.id);
    const slack = await openThread(teammate.id, {
      fresh: true,
      surface: "slack",
    });
    noteThreadMessage(slack.session_id, "any new PRs to review?");

    expect((await openThread(teammate.id)).thread.id).toBe(main.thread.id);
    expect(listThreads(teammate.id).map((t) => [t.id, t.main])).toEqual([
      [slack.thread.id, false],
      [main.thread.id, true],
    ]);

    const fresh = await openThread(teammate.id, { fresh: true });
    expect((await openThread(teammate.id)).thread.id).toBe(fresh.thread.id);
    expect(listThreads(teammate.id).find((t) => t.main)?.id).toBe(
      fresh.thread.id,
    );
  });

  it("keeps a long chat on a runner that compacts, and hands one over on a runner that can't", async () => {
    const teammate = createTeammate({ name: "Fixer" });
    const first = await openThread(teammate.id);
    const agent = appState.agents.get(first.agent_id)!;
    agent.turnsCompleted = 500;
    agent.handle = {
      initializeResponse: () => ({ commands: [{ name: "compact" }] }),
    } as unknown as AgentSession["handle"];
    expect((await openThread(teammate.id)).thread.id).toBe(first.thread.id);

    agent.handle = {
      initializeResponse: () => ({ commands: [] }),
    } as unknown as AgentSession["handle"];
    agent.runner = { displayName: "Other" } as AgentSession["runner"];
    seedConversation(first.agent_id, "why is main red?", "a flaky snapshot");
    const next = await openThread(teammate.id);

    expect(next.thread.id).not.toBe(first.thread.id);
    expect(next.thread.main).toBe(true);
    expect(startAgent.mock.lastCall?.[4]).toContain("## Where you left off");
    expect(startAgent.mock.lastCall?.[4]).toContain("a flaky snapshot");
  });

  it("starts the agent with the teammate's soul, in plan mode at propose", async () => {
    const teammate = createTeammate({
      name: "Fixer",
      soul: "You fix CI and nothing else.",
      autonomy: "propose",
    });
    await openThread(teammate.id);

    const [, , mode, resume, prompt] = startAgent.mock.calls[0];
    expect(mode).toBe("plan");
    expect(resume).toBeUndefined();
    expect(prompt).toContain("You fix CI and nothing else.");
    expect(prompt).toContain("@fixer");
  });

  it("resumes the thread's transcript after a restart under the same agent id", async () => {
    const teammate = createTeammate({ name: "Fixer" });
    const opened = await openThread(teammate.id);
    appState.agents.clear();
    appState.sessions.clear();
    transcriptRef.mockResolvedValueOnce("transcript-1");

    const again = await openThread(teammate.id);

    expect(again.agent_id).toBe(opened.agent_id);
    expect(startAgent.mock.calls[1][3]).toBe("transcript-1");
    expect(transcriptRef.mock.calls[0][0]).toContain(opened.thread.id);
  });

  it("holds the conversation to the teammate's ladder", async () => {
    const teammate = createTeammate({ name: "Fixer", autonomy: "propose" });
    const { agent_id, session_id } = await openThread(teammate.id);

    expect(automationSessionAutonomy(session_id)?.autonomy).toBe("propose");
    expect(automationDisallowedTools(session_id)).toContain("Edit");
    expect(automationWorkBlock(agent_id, null)).toContain("Refused");
    expect(memoryOwnerForAgent(agent_id)).toEqual({
      kind: "teammate",
      id: teammate.id,
    });
  });

  it("titles a thread after the first message", async () => {
    const teammate = createTeammate({ name: "Fixer" });
    const { session_id } = await openThread(teammate.id);

    noteThreadMessage(session_id, "  Why is main red\nagain?  ");
    noteThreadMessage(session_id, "second message");

    expect(listThreads(teammate.id)[0].title).toBe("Why is main red again?");
  });

  it("keeps the last message, either side, as plain text for the list", async () => {
    const teammate = createTeammate({ name: "Fixer" });
    const { session_id, thread } = await openThread(teammate.id);

    noteThreadMessage(
      session_id,
      "Follow these for feedback on the Details tabs",
    );
    expect(listThreads(teammate.id)[0].last_message).toBe(
      "Follow these for feedback on the Details tabs",
    );

    noteLastMessage(thread.id, "**Done** — following `#details` now");
    noteLastMessage(thread.id, "   ");
    const [latest] = listThreads(teammate.id);
    expect(latest.last_message).toBe("Done — following #details now");
    expect(latest.title).toBe("Follow these for feedback on the Details tabs");
    noteLastMessage(thread.id, "x".repeat(200));
    expect(listThreads(teammate.id)[0].last_message).toHaveLength(80);
  });

  it("anchors a side thread on its first message and counts the replies", async () => {
    const teammate = createTeammate({ name: "Fixer" });
    const slack = await openThread(teammate.id, {
      fresh: true,
      surface: "slack",
    });
    noteThreadMessage(slack.session_id, "what are you working on?", {
      author: "Ada",
      authorUrl: "https://slack.test/p1",
    });
    noteThreadMessage(slack.session_id, "and tomorrow?", { author: "Ada" });

    const [thread] = listThreads(teammate.id);
    expect(thread.anchor).toMatchObject({
      text: "what are you working on?",
      author: "Ada",
      author_url: "https://slack.test/p1",
    });
    expect(thread.reply_count).toBe(1);
  });

  it("marks a Slack thread unread when a message comes in", async () => {
    const teammate = createTeammate({ name: "Fixer" });
    const slack = await openThread(teammate.id, {
      fresh: true,
      surface: "slack",
    });
    expect(listThreads(teammate.id)[0].unread).toBe(false);

    noteThreadMessage(slack.session_id, "ping", { author: "Ada" });
    await vi.waitFor(() =>
      expect(listThreads(teammate.id)[0].unread).toBe(true),
    );
  });

  it("stops an archived thread's agent and forgets its session", async () => {
    const teammate = createTeammate({ name: "Fixer" });
    const { thread, session_id } = await openThread(teammate.id);

    await archiveThread(thread.id);

    expect(stopAgent).toHaveBeenCalledWith(thread.agent_id);
    expect(appState.sessions.has(session_id)).toBe(false);
    expect(teammateThreadForSession(session_id)).toBeNull();
    expect(listThreads(teammate.id)).toEqual([]);
  });

  it("deletes a teammate with its conversations", async () => {
    const teammate = createTeammate({ name: "Fixer" });
    await openThread(teammate.id);

    await deleteTeammateWithThreads(teammate.id, false);

    expect(listTeammates()).toEqual([]);
    expect(appState.agents.size).toBe(0);
  });

  it("files a conversation's proposal under its teammate", async () => {
    const { Client } =
      await import("@modelcontextprotocol/sdk/client/index.js");
    const { InMemoryTransport } =
      await import("@modelcontextprotocol/sdk/inMemory.js");
    const { McpServer } =
      await import("@modelcontextprotocol/sdk/server/mcp.js");
    const { registerAutomationTools } = await import("../mcp/automationTools");
    const { listProposals, resetProposalCache } =
      await import("../automation/proposals/manager");
    const { getAutomation } = await import("../automation/manager");
    resetProposalCache();
    const teammate = createTeammate({ name: "Fixer", autonomy: "propose" });
    const { agent_id, thread } = await openThread(teammate.id);

    const server = new McpServer({ name: "t", version: "1" });
    registerAutomationTools(server, agent_id);
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(b);
    const client = new Client({ name: "c", version: "1" });
    await client.connect(a);
    const result = await client.callTool({
      name: "emit_proposal",
      arguments: {
        title: "Fix the flaky login test",
        summary: "It times out on cold caches.",
        confidence: 0.9,
        rationale: "Two red runs this week.",
        recommended_action: "start_session",
      },
    });
    await client.close();

    expect(result.isError).toBeFalsy();
    const [proposal] = listProposals({});
    expect(proposal).toMatchObject({
      automation_id: `teammate-chat:${teammate.id}`,
      run_id: `thread:${thread.id}`,
      status: "pending",
    });
    expect(getAutomation(proposal.automation_id)?.name).toBe("Fixer");
  });
});
