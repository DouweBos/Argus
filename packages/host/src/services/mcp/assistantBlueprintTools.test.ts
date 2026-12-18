import type { Blueprint, BlueprintRun } from "@argus/remote-protocol";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appState } from "../../state";

vi.mock("../telemetry/telemetry", () => ({ capture: vi.fn() }));
const reviseBlueprintInstructions = vi.fn();
vi.mock("../blueprint/revise", () => ({ reviseBlueprintInstructions }));
const createProjectFromBlueprint = vi.fn();
vi.mock("../blueprint/create", () => ({ createProjectFromBlueprint }));

const { registerAssistantTools } = await import("./assistantTools");
const { clearChanges, listChanges, undoChange } =
  await import("../assistant/undo");
const { noteAssistantMessage, resetConfirmations } =
  await import("../assistant/confirm");
const { createBlueprint, getBlueprint, resetBlueprintCache, saveBlueprintRun } =
  await import("../blueprint/manager");

const ASSISTANT = "assistant-chat";
const LONG =
  "Set up {{name}} the way the reference does, with its release workflow.";

let home: string;
let reference: string;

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

async function change(name: string, args: Record<string, unknown>) {
  const result = await call(name, args);
  expect(result).toMatchObject({ isError: false });

  return JSON.parse(result.text) as {
    change_id: string;
    kind: string;
    action: string;
    subject: string;
    undoable: boolean;
    deltas: { key: string; before?: unknown; after?: unknown }[];
    [extra: string]: unknown;
  };
}

function git(...args: string[]) {
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
    cwd: reference,
  });
}

function blueprint(overrides: Partial<Blueprint> = {}): Blueprint {
  return createBlueprint({
    name: "Mac app",
    summary: "A SwiftUI Mac app",
    parent_dir: home,
    references: [{ path: reference, note: "release workflow" }],
    scaffold: { kind: "empty" },
    github: { enabled: false, owner: "", visibility: "private" },
    copy_project_settings_from: null,
    instructions: LONG,
    agent: { runner: null, model: null, permission_mode: null },
    ...overrides,
  });
}

function run(blueprintId: string): BlueprintRun {
  return {
    id: "run-1",
    blueprint_id: blueprintId,
    project_name: "notes",
    repo_root: path.join(home, "notes"),
    repo_url: null,
    status: "failed",
    steps: [{ key: "create_repo", status: "failed", error: "gh is missing" }],
    session_id: null,
    agent_id: null,
    started_at: Date.now(),
    finished_at: Date.now(),
  };
}

describe("assistant blueprint tools", () => {
  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "assistant-bp-"));
    reference = fs.mkdtempSync(path.join(os.tmpdir(), "assistant-bp-ref-"));
    process.env.ARGUS_HOME = home;
    resetBlueprintCache();
    resetConfirmations();
    clearChanges();
    reviseBlueprintInstructions.mockReset();
    createProjectFromBlueprint.mockReset();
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
    fs.rmSync(reference, { force: true, recursive: true });
  });

  it("reads a blueprint with its references' drift and its runs", async () => {
    const b = blueprint({
      references: [
        { path: reference, note: "release workflow" },
        { path: path.join(home, "gone"), note: "lint setup" },
      ],
    });
    git("init", "-q");
    git("commit", "-q", "--allow-empty", "-m", "one");
    git("commit", "-q", "--allow-empty", "-m", "two");
    saveBlueprintRun(run(b.id));

    const list = JSON.parse((await call("list_blueprints")).text);
    expect(list).toEqual([
      expect.objectContaining({
        id: b.id,
        link: `argus://blueprints/${b.id}`,
        projects_made: 1,
        last_run: expect.objectContaining({ status: "failed" }),
      }),
    ]);

    const detail = JSON.parse(
      (await call("get_blueprint", { blueprint_id: b.id })).text,
    );
    expect(detail.instructions).toBe(LONG);
    expect(detail.references).toEqual([
      expect.objectContaining({
        path: reference,
        exists: true,
        commits_since_update: 2,
      }),
      expect.objectContaining({ exists: false, commits_since_update: null }),
    ]);
    expect(detail.recent_runs[0].failed_step).toMatchObject({
      key: "create_repo",
      error: "gh is missing",
    });
  });

  it("edits a blueprint with a card and undo puts it back", async () => {
    const b = blueprint();

    const card = await change("update_blueprint", {
      blueprint_id: b.id,
      patch: { name: "Mac app v2", instructions: `${LONG} And notarize.` },
    });
    expect(card).toMatchObject({
      kind: "blueprint",
      action: "update",
      subject: "Mac app v2",
      undoable: true,
    });
    expect(card.deltas).toEqual(
      expect.arrayContaining([
        { key: "name", before: "Mac app", after: "Mac app v2" },
        { key: "instructions", after: "Rewritten" },
      ]),
    );

    await undoChange(card.change_id);
    expect(getBlueprint(b.id)).toMatchObject({
      name: "Mac app",
      instructions: LONG,
    });
  });

  it("revises instructions from the references and saves them with undo", async () => {
    const b = blueprint();
    reviseBlueprintInstructions.mockResolvedValue({
      instructions: `${LONG} Use pnpm 12.`,
    });

    const card = await change("revise_blueprint", {
      blueprint_id: b.id,
      note: "the reference moved to pnpm 12",
    });
    expect(reviseBlueprintInstructions).toHaveBeenCalledWith({
      instructions: LONG,
      note: "the reference moved to pnpm 12",
      name: "Mac app",
      references: [reference],
    });
    expect(card.deltas).toEqual([{ key: "instructions", after: "Rewritten" }]);
    expect(getBlueprint(b.id)?.instructions).toBe(`${LONG} Use pnpm 12.`);

    await undoChange(card.change_id);
    expect(getBlueprint(b.id)?.instructions).toBe(LONG);
  });

  it("creates a blueprint and undo deletes it", async () => {
    const card = await change("create_blueprint", {
      input: {
        name: "CLI",
        summary: "A Node CLI",
        parent_dir: home,
        references: [{ path: reference, note: "bin setup" }],
        scaffold: { kind: "empty" },
        github: { enabled: false, owner: "", visibility: "private" },
        copy_project_settings_from: null,
        instructions: "Build {{name}}",
        agent: { runner: null, model: null, permission_mode: null },
      },
    });
    expect(card).toMatchObject({
      kind: "blueprint",
      action: "create",
      subject: "CLI",
    });
    expect(getBlueprint(card.blueprint_id as string)).not.toBeNull();

    await undoChange(card.change_id);
    expect(getBlueprint(card.blueprint_id as string)).toBeNull();
  });

  it("deletes only after a yes, and undo restores the same blueprint", async () => {
    const b = blueprint();

    const asked = await call("delete_blueprint", { blueprint_id: b.id });
    expect(asked.text).toMatch(/Delete the blueprint "Mac app"\?/);
    expect(getBlueprint(b.id)).not.toBeNull();
    const token = /confirmation "([0-9a-f]+)"/.exec(asked.text)![1];
    noteAssistantMessage("assistant");

    const card = await change("delete_blueprint", {
      blueprint_id: b.id,
      confirmation: token,
    });
    expect(card).toMatchObject({ action: "delete", subject: "Mac app" });
    expect(getBlueprint(b.id)).toBeNull();

    await undoChange(card.change_id);
    expect(getBlueprint(b.id)).toEqual(b);
  });

  it("starts a project from a blueprint only after a yes, without undo", async () => {
    const b = blueprint();
    createProjectFromBlueprint.mockResolvedValue({
      ...run(b.id),
      status: "running",
    });
    const args = {
      blueprint_id: b.id,
      name: "notes",
      description: "A notes app",
    };

    const asked = await call("create_project_from_blueprint", args);
    expect(asked.text).toMatch(/Create the project "notes" from "Mac app"/);
    expect(createProjectFromBlueprint).not.toHaveBeenCalled();
    expect(listChanges()).toHaveLength(0);
    const token = /confirmation "([0-9a-f]+)"/.exec(asked.text)![1];
    noteAssistantMessage("assistant");

    const card = await change("create_project_from_blueprint", {
      ...args,
      confirmation: token,
    });
    expect(createProjectFromBlueprint).toHaveBeenCalledWith({
      blueprintId: b.id,
      name: "notes",
      description: "A notes app",
    });
    expect(card).toMatchObject({
      kind: "blueprint",
      action: "run",
      undoable: false,
      link: `argus://blueprints/${b.id}`,
    });
  });
});
