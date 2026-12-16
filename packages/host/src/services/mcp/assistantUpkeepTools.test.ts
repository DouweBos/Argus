/** The assistant's tools for memories, follow ends, templates and pending teammate changes. */

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appState } from "../../state";

vi.mock("../telemetry/telemetry", () => ({ capture: vi.fn() }));
const resolveFollowLink = vi.fn();
vi.mock("../signals/follows/resolve", () => ({ resolveFollowLink }));
vi.mock("../teammate/threads", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  openThread: vi.fn(() => Promise.resolve({ agent_id: "agent-1" })),
}));
vi.mock("../signals/follows/events", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  pollFollow: vi.fn(() =>
    Promise.resolve({ events: [], unreachable: null, cursor: 0 }),
  ),
}));
vi.mock("../automation/runner", async () => {
  const { createRun } = await import("../automation/manager");

  return {
    startAutomationRun: vi.fn((id: string) => createRun(id, "running", "x")),
  };
});
vi.mock("../agent/conversation/actions", () => ({
  submitAgentMessage: vi.fn(() => Promise.resolve()),
}));

const { registerAssistantTools } = await import("./assistantTools");
const { clearChanges, undoChange } = await import("../assistant/undo");
const { createAutomation, getAutomation, resetAutomationCache } =
  await import("../automation/manager");
const { listMemories, saveMemory } = await import("../automation/memory/store");
const { addDuty, createTeammate, dutiesOf, getTeammate } =
  await import("../teammate/manager");
const { resetTeammateCache } = await import("../teammate/registry");
const { resetThreadCache } = await import("../teammate/threads");
const { applySoul, resetSelfChanges, selfChange } =
  await import("../teammate/selfChange");
const { readSoul } = await import("../teammate/soul");

const ASSISTANT = "assistant-chat";
const DAY = 24 * 60 * 60_000;
let home: string;

async function call(name: string, args: Record<string, unknown> = {}) {
  const server = new McpServer({ name: "test", version: "1.0.0" });
  registerAssistantTools(server, ASSISTANT);
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "caller", version: "1.0.0" });
  await client.connect(clientTransport);
  const result = (await client.callTool({ name, arguments: args })) as {
    content: { text: string }[];
    isError?: boolean;
  };

  return { text: result.content[0]!.text, isError: Boolean(result.isError) };
}

async function ok<T = Record<string, unknown>>(
  name: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const result = await call(name, args);
  expect(result).toMatchObject({ isError: false });

  return JSON.parse(result.text) as T;
}

const MEMORY = {
  name: "merge-flow",
  description: "Where merges live",
  type: "project" as const,
  body: "`merge.ts`",
};

describe("assistant upkeep tools", () => {
  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "assistant-upkeep-"));
    process.env.ARGUS_HOME = home;
    resetAutomationCache();
    resetTeammateCache();
    resetThreadCache();
    resetSelfChanges();
    clearChanges();
    appState.sessions.set("assistant", {
      id: "assistant",
      kind: "assistant",
    } as never);
    appState.agents.set(ASSISTANT, { sessionId: "assistant" } as never);
  });

  afterEach(() => {
    appState.sessions.delete("assistant");
    appState.agents.delete(ASSISTANT);
    delete process.env.ARGUS_HOME;
    fs.rmSync(home, { force: true, recursive: true });
  });

  it("saves, rewrites and deletes a teammate's memory, each with undo", async () => {
    const teammate = createTeammate({ name: "Scout" });
    const owner = { kind: "teammate" as const, id: teammate.id };

    const saved = await ok<{ change_id: string; kind: string }>("save_memory", {
      teammate_id: teammate.id,
      input: MEMORY,
    });
    expect(saved.kind).toBe("teammate");
    await expect(
      ok("list_memories", { teammate_id: teammate.id }),
    ).resolves.toEqual([expect.objectContaining({ name: "merge-flow" })]);

    const rewritten = await ok<{ change_id: string }>("save_memory", {
      teammate_id: teammate.id,
      input: { ...MEMORY, body: "`git/merge.ts`" },
    });
    await undoChange(rewritten.change_id);
    expect(listMemories(owner)[0]!.body).toBe("`merge.ts`");

    const deleted = await ok<{ change_id: string }>("delete_memory", {
      teammate_id: teammate.id,
      name: "merge-flow",
    });
    expect(listMemories(owner)).toEqual([]);
    await undoChange(deleted.change_id);
    expect(listMemories(owner)).toHaveLength(1);

    await undoChange(saved.change_id);
    expect(listMemories(owner)).toEqual([]);
  });

  it("reads a job's memory as its teammate's", async () => {
    const teammate = createTeammate({ name: "Scout" });
    const job = addDuty(teammate.id, {
      name: "Triage",
      playbook: "# T",
      trigger: { kind: "manual" },
    });
    saveMemory({ kind: "teammate", id: teammate.id }, MEMORY);

    await expect(
      ok("list_memories", { automation_id: job.id }),
    ).resolves.toEqual([expect.objectContaining({ name: "merge-flow" })]);
  });

  it("extends a follow and undo puts its end back", async () => {
    resolveFollowLink.mockResolvedValue({
      follow: {
        kind: "slack_channel",
        url: "https://acme.slack.com/archives/C1",
        ref: { channel: "C1" },
        title: "#feedback",
        feature_terms: [],
        unreachable: null,
      },
      derived: [],
    });
    const a = createAutomation({
      name: "Watch",
      playbook: "# W",
      trigger: {
        kind: "signal",
        on: ["channel_message"],
        labels: [],
        fire: "each",
        max_runs_per_hour: 4,
      },
    });
    await ok("follow", {
      automation_id: a.id,
      url: "https://acme.slack.com/archives/C1",
      reason: "feedback",
    });
    const follow = getAutomation(a.id)!.follows![0]!;

    const card = await ok<{ change_id: string; action: string }>(
      "extend_follow",
      { automation_id: a.id, follow_id: follow.id, days: null },
    );
    expect(card.action).toBe("follow");
    expect(getAutomation(a.id)!.follows![0]!.ends_at).toBeNull();
    await undoChange(card.change_id);
    expect(getAutomation(a.id)!.follows![0]!.ends_at).toBe(follow.ends_at);
    expect(follow.ends_at! - Date.now()).toBeGreaterThan(13 * DAY);
  });

  it("offers Catch up after a follow and starts it on the user's yes, linking the run", async () => {
    resolveFollowLink.mockResolvedValue({
      follow: {
        kind: "slack_channel",
        url: "https://acme.slack.com/archives/C1",
        ref: { channel: "C1" },
        title: "#feedback",
        feature_terms: [],
        unreachable: null,
      },
      derived: [],
    });
    const a = createAutomation({
      name: "Watch",
      playbook: "# W",
      trigger: {
        kind: "signal",
        on: ["channel_message"],
        labels: [],
        fire: "each",
        max_runs_per_hour: 4,
      },
    });
    const followed = await ok<{
      change_id: string;
      next: string;
      catch_up: { run_id: string | null };
    }>("follow", {
      automation_id: a.id,
      url: "https://acme.slack.com/archives/C1",
      reason: "feedback",
    });
    expect(followed.next).toContain("Want me to look for feedback so far?");
    expect(followed.catch_up.run_id).toBeNull();

    const started = await ok<{
      line: string;
      link: string;
      catch_up: { run_id: string };
    }>("catch_up", { change_id: followed.change_id });
    expect(started.line).toBe("Catching up on #feedback");
    expect(started.link).toContain(started.catch_up.run_id);
  });

  it("hires Feedback Watcher from the gallery, off, and undo deletes it with its jobs", async () => {
    const templates = await ok<{ template_id: string }[]>(
      "list_teammate_templates",
    );
    expect(templates.map((t) => t.template_id)).toContain("feedback-watcher");

    const card = await ok<{ change_id: string; teammate_id: string }>(
      "create_teammate_from_template",
      { template_id: "feedback-watcher", repo_roots: [home] },
    );
    const teammate = getTeammate(card.teammate_id)!;
    expect(teammate).toMatchObject({
      name: "Feedback Watcher",
      enabled: false,
    });
    const jobs = dutiesOf(teammate.id);
    expect(jobs.length).toBeGreaterThan(0);

    await undoChange(card.change_id);
    expect(getTeammate(card.teammate_id)).toBeNull();
    expect(getAutomation(jobs[0]!.id)).toBeNull();
  });

  it("lists a teammate's pending changes, accepts one as the owner and declines another", async () => {
    const teammate = createTeammate({ name: "Scout" });
    const ask = (soul: string) =>
      selfChange({
        teammateId: teammate.id,
        ownerTurn: false,
        action: "soul",
        what: "rewrite your soul",
        askedBy: "Someone in Slack",
        apply: () => applySoul(teammate.id, soul),
      });
    const first = await ask("Be brief.");
    const second = await ask("Be loud.");
    const pendingId = (o: typeof first) => (o.applied ? "" : o.pendingId);

    const pending = await ok<{ pending_id: string; what: string }[]>(
      "list_pending_teammate_changes",
      { teammate_id: teammate.id },
    );
    expect(pending.map((p) => p.pending_id).sort()).toEqual(
      [pendingId(first), pendingId(second)].sort(),
    );

    const accepted = await ok<{ change_id: string }>("accept_teammate_change", {
      teammate_id: teammate.id,
      pending_id: pendingId(first),
    });
    expect(readSoul(teammate.id)).toBe("Be brief.");
    await ok("decline_teammate_change", { pending_id: pendingId(second) });
    await expect(ok("list_pending_teammate_changes")).resolves.toEqual([]);
    expect(readSoul(teammate.id)).toBe("Be brief.");

    await undoChange(accepted.change_id);
    expect(readSoul(teammate.id)).not.toBe("Be brief.");
  });
});
