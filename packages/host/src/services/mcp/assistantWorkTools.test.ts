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
vi.mock("../automation/runner", () => ({
  startAutomationRun: vi.fn((automationId: string) => ({
    id: "run-1",
    automation_id: automationId,
    status: "running",
    error: null,
  })),
}));

const { registerAssistantTools } = await import("./assistantTools");
const { clearChanges, listChanges, undoChange } =
  await import("../assistant/undo");
const { noteAssistantMessage, resetConfirmations } =
  await import("../assistant/confirm");
const {
  createAutomation,
  createRun,
  getAutomation,
  listAutomationRuns,
  listAutomations,
  resetAutomationCache,
} = await import("../automation/manager");
const { listMemories, saveMemory } = await import("../automation/memory/store");
const { createProposal, listProposals, resetProposalCache } =
  await import("../automation/proposals/manager");
const { addDuty, createTeammate, dutiesOf, getTeammate, listTeammates } =
  await import("../teammate/manager");
const { resetTeammateCache } = await import("../teammate/registry");
const { readSoul } = await import("../teammate/soul");
const { resetThreadCache } = await import("../teammate/threads");

const ASSISTANT = "assistant-chat";
const MEMORY = {
  name: "merge-flow",
  description: "Where merges live",
  type: "project" as const,
  body: "`merge.ts`",
};

let home: string;
let repoRoot: string;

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

interface Card {
  change_id: string;
  kind: string;
  action: string;
  subject: string | null;
  undoable: boolean;
  deltas: { key: string; before?: unknown; after?: unknown }[];
  [extra: string]: unknown;
}

async function change(name: string, args: Record<string, unknown>) {
  const result = await call(name, args);
  expect(result).toMatchObject({ isError: false });

  return JSON.parse(result.text) as Card;
}

/** The user's "yes": the first call asks, the user answers, the second acts. */
async function confirmed(name: string, args: Record<string, unknown>) {
  const asked = await call(name, args);
  expect(asked.text).toMatch(/go-ahead/);
  const token = /confirmation "([0-9a-f]+)"/.exec(asked.text)![1];
  noteAssistantMessage("assistant");

  return change(name, { ...args, confirmation: token });
}

function automation(overrides: Record<string, unknown> = {}) {
  return createAutomation({
    name: "Nightly triage",
    playbook: "# Triage",
    trigger: {
      kind: "schedule",
      cron: "0 9 * * *",
      timezone: "Europe/Amsterdam",
      catch_up: false,
    },
    scope: { repo_roots: [repoRoot] },
    ...overrides,
  });
}

describe("assistant automation and teammate tools", () => {
  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "assistant-work-"));
    repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "assistant-work-repo-"));
    process.env.ARGUS_HOME = home;
    resetAutomationCache();
    resetTeammateCache();
    resetThreadCache();
    resetProposalCache();
    resetConfirmations();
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
    fs.rmSync(repoRoot, { force: true, recursive: true });
  });

  it("lists automations with schedule, projects, owner and last run", async () => {
    const a = automation();
    createRun(a.id, "failed", "manual", "boom");
    const list = JSON.parse((await call("list_automations")).text) as {
      id: string;
      schedule: string;
      projects: string[];
      teammate: unknown;
      last_run: { status: string; error: string };
    }[];
    expect(list).toHaveLength(listAutomations().length);
    const row = list.find((r) => r.id === a.id)!;
    expect(row.schedule).toMatch(/Europe\/Amsterdam/);
    expect(row.projects).toEqual([repoRoot]);
    expect(row.teammate).toBeNull();
    expect(row.last_run).toMatchObject({ status: "failed", error: "boom" });

    const detail = JSON.parse(
      (await call("get_automation", { automation_id: a.id })).text,
    ) as { playbook: string; recent_runs: unknown[] };
    expect(detail.playbook).toBe("# Triage");
    expect(detail.recent_runs).toHaveLength(1);
  });

  it("lists teammates with their jobs and reads one in full", async () => {
    const t = createTeammate({ name: "Reviewer", soul: "Be kind." });
    const job = addDuty(t.id, {
      name: "Review PRs",
      playbook: "# Review",
      trigger: { kind: "manual" },
    });
    const list = JSON.parse((await call("list_teammates")).text) as {
      id: string;
      jobs: { id: string; schedule: string }[];
    }[];
    expect(list[0]!.jobs).toEqual([
      expect.objectContaining({ id: job.id, schedule: "Manual" }),
    ]);
    const full = JSON.parse(
      (await call("get_teammate", { teammate_id: t.id })).text,
    ) as { soul: string; jobs: unknown[] };
    expect(full.soul).toBe("Be kind.");
    expect(full.jobs).toHaveLength(1);
  });

  it("creates an automation and undo deletes it", async () => {
    const card = await change("create_automation", {
      input: {
        name: "Weekly report",
        playbook: "# Report",
        trigger: { kind: "manual" },
      },
    });
    expect(card).toMatchObject({
      kind: "automation",
      action: "create",
      subject: "Weekly report",
      undoable: true,
    });
    const id = card.automation_id as string;
    expect(getAutomation(id)).not.toBeNull();
    await undoChange(card.change_id);
    expect(getAutomation(id)).toBeNull();
  });

  it("edits an automation with a readable card and undoes it", async () => {
    const a = automation();
    const card = await change("update_automation", {
      automation_id: a.id,
      patch: { name: "Morning triage", trigger: { kind: "manual" } },
    });
    expect(card.deltas).toEqual([
      { key: "name", before: "Nightly triage", after: "Morning triage" },
      {
        key: "schedule",
        before: expect.stringMatching(/Europe\/Amsterdam/),
        after: "Manual",
      },
    ]);
    await undoChange(card.change_id);
    expect(getAutomation(a.id)).toMatchObject({
      name: "Nightly triage",
      trigger: { kind: "schedule", cron: "0 9 * * *" },
    });
  });

  it("follows a link on a signal job, lists it, and undo takes it off", async () => {
    resolveFollowLink.mockResolvedValue({
      follow: {
        kind: "slack_thread",
        url: "https://acme.slack.com/archives/C1/p1700000000000100",
        ref: { channel: "C1", thread_ts: "1700000000.000100" },
        title: "Tabs feel slow",
        feature_terms: [],
        unreachable: null,
      },
      derived: [],
    });
    const a = automation({
      trigger: {
        kind: "signal",
        on: ["thread_reply"],
        labels: [],
        fire: "each",
        max_runs_per_hour: 4,
      },
    });
    const card = await change("follow", {
      automation_id: a.id,
      url: "https://acme.slack.com/archives/C1/p1700000000000100",
      reason: "feedback on tabs",
    });
    expect(card).toMatchObject({ action: "follow", undoable: true });
    const detail = JSON.parse(
      (await call("get_automation", { automation_id: a.id })).text,
    ) as { following: { follow_id: string; title: string }[] };
    expect(detail.following).toEqual([
      expect.objectContaining({ title: "Tabs feel slow" }),
    ]);
    await undoChange(card.change_id);
    expect(getAutomation(a.id)!.follows ?? []).toEqual([]);
  });

  it("turns an automation off and back on with undo", async () => {
    const a = automation({ enabled: true });
    const card = await change("set_automation_enabled", {
      automation_id: a.id,
      enabled: false,
    });
    expect(card.action).toBe("disable");
    expect(getAutomation(a.id)!.enabled).toBe(false);
    await undoChange(card.change_id);
    expect(getAutomation(a.id)!.enabled).toBe(true);
  });

  it("runs an automation without offering undo", async () => {
    const a = automation();
    const card = await change("run_automation", { automation_id: a.id });
    expect(card).toMatchObject({ action: "run", undoable: false });
    await expect(undoChange(card.change_id)).rejects.toMatch(/can't be undone/);
  });

  it("deletes only after the user says yes, and undo restores the same automation", async () => {
    const a = automation();
    const run = createRun(a.id, "succeeded", "manual");
    saveMemory({ kind: "automation", id: a.id }, MEMORY);
    createProposal({
      run_id: run.id,
      automation_id: a.id,
      title: "Fix it",
      summary: "Fix it.",
      confidence: 0.9,
      rationale: "It broke.",
      recommended_action: "review",
      repo_root: repoRoot,
    });

    const asked = await call("delete_automation", { automation_id: a.id });
    expect(asked.isError).toBe(false);
    expect(asked.text).toMatch(/Delete the automation "Nightly triage"\?/);
    expect(getAutomation(a.id)).not.toBeNull();
    expect(listChanges()).toHaveLength(0);

    // The code alone isn't a yes: the user has to have answered.
    const token = /confirmation "([0-9a-f]+)"/.exec(asked.text)![1];
    const early = await call("delete_automation", {
      automation_id: a.id,
      confirmation: token,
    });
    expect(early.text).toMatch(/hasn't answered/);
    expect(getAutomation(a.id)).not.toBeNull();

    noteAssistantMessage("assistant");
    const card = await change("delete_automation", {
      automation_id: a.id,
      confirmation: token,
    });
    expect(card).toMatchObject({ action: "delete", subject: "Nightly triage" });
    expect(getAutomation(a.id)).toBeNull();
    expect(listMemories({ kind: "automation", id: a.id })).toHaveLength(0);

    await undoChange(card.change_id);
    expect(getAutomation(a.id)).toMatchObject({ id: a.id, name: a.name });
    expect(listAutomationRuns(a.id).map((r) => r.id)).toEqual([run.id]);
    expect(listMemories({ kind: "automation", id: a.id })).toEqual([
      expect.objectContaining({ name: "merge-flow" }),
    ]);
    expect(listProposals({ automationId: a.id })).toHaveLength(1);
  });

  it("moves an automation to a new teammate, memories and all, and undo moves it back", async () => {
    const a = automation();
    saveMemory({ kind: "automation", id: a.id }, MEMORY);

    const card = await confirmed("move_automation_to_teammate", {
      automation_id: a.id,
      teammate_id: null,
    });
    const teammateId = card.teammate_id as string;
    expect(card).toMatchObject({ action: "move", subject: "Nightly triage" });
    expect(getAutomation(a.id)!.teammate_id).toBe(teammateId);
    expect(listMemories({ kind: "teammate", id: teammateId })).toHaveLength(1);
    expect(listMemories({ kind: "automation", id: a.id })).toHaveLength(0);

    await undoChange(card.change_id);
    expect(getAutomation(a.id)!.teammate_id).toBeNull();
    expect(listMemories({ kind: "automation", id: a.id })).toHaveLength(1);
    expect(getTeammate(teammateId)).toBeNull();
  });

  it("moves an automation to an existing teammate and keeps that teammate on undo", async () => {
    const t = createTeammate({ name: "Reviewer" });
    const a = automation();
    const card = await confirmed("move_automation_to_teammate", {
      automation_id: a.id,
      teammate_id: t.id,
    });
    expect(card.deltas).toEqual([{ key: "teammate", after: "Reviewer" }]);
    expect(dutiesOf(t.id).map((d) => d.id)).toEqual([a.id]);
    await undoChange(card.change_id);
    expect(dutiesOf(t.id)).toHaveLength(0);
    expect(getTeammate(t.id)).not.toBeNull();
  });

  it("creates, edits and switches a teammate, its jobs following and coming back", async () => {
    const created = await change("create_teammate", {
      input: { name: "Fixer", soul: "Fix CI." },
    });
    const id = created.teammate_id as string;
    expect(created).toMatchObject({ kind: "teammate", action: "create" });

    const edited = await change("update_teammate", {
      teammate_id: id,
      patch: { tagline: "Keeps CI green" },
      soul: "Fix CI, then report.",
    });
    expect(edited.deltas.map((d) => d.key)).toEqual(["tagline", "soul"]);
    await undoChange(edited.change_id);
    expect(getTeammate(id)!.tagline).toBe("");
    expect(readSoul(id)).toBe("Fix CI.");

    const job = await change("add_teammate_job", {
      teammate_id: id,
      input: {
        name: "Watch CI",
        playbook: "# CI",
        trigger: { kind: "manual" },
      },
    });
    const jobId = job.automation_id as string;
    expect(job).toMatchObject({ action: "add_job", subject: "Fixer" });
    expect(dutiesOf(id).map((d) => d.id)).toEqual([jobId]);

    const on = await change("set_teammate_enabled", {
      teammate_id: id,
      enabled: true,
    });
    expect(getAutomation(jobId)!.enabled).toBe(true);
    await undoChange(on.change_id);
    expect(getTeammate(id)!.enabled).toBe(false);
    expect(getAutomation(jobId)!.enabled).toBe(false);

    const removed = await change("remove_teammate_job", {
      automation_id: jobId,
    });
    expect(getAutomation(jobId)!.teammate_id).toBeNull();
    await undoChange(removed.change_id);
    expect(getAutomation(jobId)!.teammate_id).toBe(id);

    await undoChange(job.change_id);
    expect(getAutomation(jobId)).toBeNull();
    await undoChange(created.change_id);
    expect(getTeammate(id)).toBeNull();
  });

  it("deletes a teammate and its jobs after a yes, and undo brings it all back", async () => {
    const t = createTeammate({ name: "Reviewer", soul: "Be kind." });
    const job = addDuty(t.id, {
      name: "Review PRs",
      playbook: "# Review",
      trigger: { kind: "manual" },
    });
    saveMemory({ kind: "teammate", id: t.id }, MEMORY);

    const card = await confirmed("delete_teammate", {
      teammate_id: t.id,
      keep_jobs: false,
    });
    expect(card.deltas).toEqual([{ key: "jobs", after: "Deleted" }]);
    expect(listTeammates()).toHaveLength(0);
    expect(getAutomation(job.id)).toBeNull();

    await undoChange(card.change_id);
    expect(getTeammate(t.id)).toMatchObject({ name: "Reviewer" });
    expect(readSoul(t.id)).toBe("Be kind.");
    expect(listMemories({ kind: "teammate", id: t.id })).toHaveLength(1);
    expect(getAutomation(job.id)!.teammate_id).toBe(t.id);
  });

  it("puts kept jobs back on their teammate on undo", async () => {
    const t = createTeammate({ name: "Reviewer", enabled: true });
    const job = addDuty(t.id, {
      name: "Review PRs",
      playbook: "# Review",
      trigger: { kind: "manual" },
      enabled: true,
    });
    const card = await confirmed("delete_teammate", {
      teammate_id: t.id,
      keep_jobs: true,
    });
    expect(getAutomation(job.id)).toMatchObject({
      teammate_id: null,
      enabled: false,
    });
    await undoChange(card.change_id);
    expect(getAutomation(job.id)).toMatchObject({
      teammate_id: t.id,
      enabled: true,
    });
  });

  it("refuses an unknown automation with an error the assistant reads", async () => {
    const result = await call("set_automation_enabled", {
      automation_id: "nope",
      enabled: true,
    });
    expect(result.isError).toBe(true);
    expect(result.text).toMatch(/Automation not found/);
  });
});
