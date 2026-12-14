/**
 * `create_session`'s `linked_projects` and `link_session_project`: both go
 * through `makeCrossProjectSession`, and an automation is held to the
 * autonomy of every project it links.
 */

import type { AgentSession } from "../agent/models";
import type { Automation } from "../automation/models";
import type { Session } from "../session/models";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetHostEventSinks } from "@argus/host/bus";
import { appState } from "../../state";

const disabledIn = vi.hoisted(() => new Set<string>());
const automationIdRef = vi.hoisted(() => ({ current: "" }));

vi.mock("../../main", () => ({ getMainWindow: () => null }));
vi.mock("../session/manager", () => ({
  addRepoRoot: vi.fn(),
  createSession: vi.fn(),
  createHeadSession: vi.fn(),
  deleteSession: vi.fn(async () => {}),
  listSessions: vi.fn(() => []),
}));
vi.mock("../session/crossProject", () => ({
  makeCrossProjectSession: vi.fn(),
}));
vi.mock("../session/argusConfig", async (importOriginal) => {
  const real: Record<string, unknown> = await importOriginal();

  return {
    ...real,
    loadArgusConfig: (root: string) =>
      disabledIn.has(root)
        ? { automations: { disabled: [automationIdRef.current] } }
        : {},
  };
});
vi.mock("./projects", () => ({ ensureRepoRegistered: vi.fn() }));
vi.mock("./projectDiscovery", () => ({
  isGitRepo: vi.fn(() => true),
  collectAllProjects: vi.fn(() => [
    { path: "/repos/app" },
    { path: "/repos/api" },
  ]),
}));

const { createMcpServer } = await import("./server");
const { createAutomation, createRun, resetAutomationCache, updateRun } =
  await import("../automation/manager");
const { resetProposalCache } = await import("../automation/proposals/manager");
const {
  automationOwningSession,
  recordAutomationSession,
  resetOwnedSessionCache,
} = await import("../automation/ownedSessions");
const { createSession } = await import("../session/manager");
const { makeCrossProjectSession } = await import("../session/crossProject");

const APP = "/repos/app";
const API = "/repos/api";
let home: string;
let previousHome: string | undefined;

function session(id: string, extra: Partial<Session> = {}): Session {
  return {
    id,
    kind: "worktree",
    branch: "feat/x",
    display_name: "X",
    description: "",
    path: `/wt/${id}`,
    repo_root: APP,
    status: "ready",
    base_branch: "main",
    ...extra,
  };
}

function linkedResult(primaryId: string) {
  const primary = appState.sessions.get(primaryId)!;
  const linked = session("linked-1", {
    repo_root: API,
    cross_project_of: primaryId,
  });
  appState.sessions.set(linked.id, linked);
  const withLinks = {
    ...primary,
    linked_repos: [
      {
        session_id: linked.id,
        repo_root: API,
        worktree_path: linked.path,
        branch: linked.branch,
        base_branch: "main",
      },
    ],
  };

  return { session: withLinks, failed: [] };
}

function registerHost(autonomy: Automation["autonomy"]) {
  const automation = createAutomation({
    name: "Ticket",
    playbook: "Implement the ticket.",
    trigger: { kind: "manual" },
    scope: { repo_roots: [APP, API] },
    autonomy,
  });
  automationIdRef.current = automation.id;
  appState.sessions.set("host", {
    ...session("host"),
    kind: "automation_host",
    path: home,
    repo_root: home,
  });
  appState.agents.set("host-agent", {
    agentId: "host-agent",
    sessionId: "host",
    status: "running",
  } as AgentSession);
  const run = createRun(automation.id, "running", "manual");
  updateRun(run.id, { host_session_id: "host" });

  return { automation, runId: run.id };
}

async function connect(callerAgentId: string | undefined) {
  const server = createMcpServer(callerAgentId);
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "caller", version: "1.0.0" });
  await client.connect(clientTransport);

  return client;
}

function textOf(result: Awaited<ReturnType<Client["callTool"]>>): string {
  return (result.content as { text: string }[])[0]!.text;
}

describe("cross-project sessions over MCP", () => {
  beforeEach(() => {
    previousHome = process.env.ARGUS_HOME;
    home = fs.mkdtempSync(path.join(os.tmpdir(), "argus-xp-mcp-"));
    process.env.ARGUS_HOME = home;
    fs.writeFileSync(
      path.join(home, "app-settings.json"),
      JSON.stringify({
        version: 1,
        settings: { default_autonomy: "auto_merge" },
      }),
    );
    resetAutomationCache();
    resetProposalCache();
    resetOwnedSessionCache();
    resetHostEventSinks();
    appState.sessions.clear();
    appState.agents.clear();
    appState.repoRoots.clear();
    appState.repoRoots.add(APP);
    disabledIn.clear();
    vi.mocked(createSession).mockReset();
    vi.mocked(makeCrossProjectSession).mockReset();
    vi.mocked(createSession).mockImplementation(async (repoRoot) => {
      const s = session("primary", { repo_root: repoRoot });
      appState.sessions.set(s.id, s);

      return s;
    });
    vi.mocked(makeCrossProjectSession).mockImplementation(async (id) =>
      linkedResult(id),
    );
  });

  afterEach(() => {
    resetHostEventSinks();
    if (previousHome === undefined) {
      delete process.env.ARGUS_HOME;
    } else {
      process.env.ARGUS_HOME = previousHome;
    }
    fs.rmSync(home, { force: true, recursive: true });
  });

  it("creates the session with its worktree ready and links the projects", async () => {
    const client = await connect(undefined);

    const result = await client.callTool({
      name: "create_session",
      arguments: {
        name: "ticket",
        project_path: APP,
        linked_projects: [API, APP],
      },
    });

    expect(result.isError).toBeFalsy();
    expect(vi.mocked(createSession).mock.calls[0]![6]).toMatchObject({
      awaitWorktreeReady: true,
    });
    expect(makeCrossProjectSession).toHaveBeenCalledWith(
      "primary",
      [API],
      "agent",
    );
    const payload = JSON.parse(textOf(result));
    expect(payload.linked_projects).toEqual([
      expect.objectContaining({ project_path: API, session_id: "linked-1" }),
    ]);
    await client.close();
  });

  it("refuses a project it doesn't know of before creating anything", async () => {
    const client = await connect(undefined);

    const result = await client.callTool({
      name: "create_session",
      arguments: {
        name: "ticket",
        project_path: APP,
        linked_projects: ["/repos/stranger"],
      },
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("Unknown project");
    expect(createSession).not.toHaveBeenCalled();
    await client.close();
  });

  it("refuses an automation a linked project disables", async () => {
    registerHost("auto_merge");
    disabledIn.add(API);
    const client = await connect("host-agent");

    const result = await client.callTool({
      name: "create_session",
      arguments: { name: "ticket", project_path: APP, linked_projects: [API] },
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain(API);
    expect(createSession).not.toHaveBeenCalled();
    await client.close();
  });

  it("claims an automation's linked worktrees as its own", async () => {
    registerHost("draft");
    const client = await connect("host-agent");

    const result = await client.callTool({
      name: "create_session",
      arguments: { name: "ticket", project_path: APP, linked_projects: [API] },
    });

    expect(result.isError).toBeFalsy();
    expect(automationOwningSession("primary")).not.toBeNull();
    expect(automationOwningSession("linked-1")).not.toBeNull();
    await client.close();
  });

  it("links a project to the caller's own session", async () => {
    appState.sessions.set("mine", session("mine"));
    appState.agents.set("agent-1", {
      agentId: "agent-1",
      sessionId: "mine",
      status: "running",
    } as AgentSession);
    const client = await connect("agent-1");

    const result = await client.callTool({
      name: "link_session_project",
      arguments: { projects: [API] },
    });

    expect(result.isError).toBeFalsy();
    expect(makeCrossProjectSession).toHaveBeenCalledWith(
      "mine",
      [API],
      "agent",
    );
    await client.close();
  });

  it("links through the primary when called from a linked repo's session", async () => {
    appState.sessions.set("mine", session("mine"));
    appState.sessions.set(
      "member",
      session("member", { repo_root: API, cross_project_of: "mine" }),
    );
    appState.agents.set("agent-1", {
      agentId: "agent-1",
      sessionId: "member",
      status: "running",
    } as AgentSession);
    const client = await connect("agent-1");

    await client.callTool({
      name: "link_session_project",
      arguments: { projects: ["/repos/app"] },
    });

    expect(makeCrossProjectSession).toHaveBeenCalledWith(
      "mine",
      ["/repos/app"],
      "agent",
    );
    await client.close();
  });

  it("refuses an automation linking into a session it did not create", async () => {
    const { automation, runId } = registerHost("auto_merge");
    appState.sessions.set("human", session("human"));
    const client = await connect("host-agent");

    const refused = await client.callTool({
      name: "link_session_project",
      arguments: { session: "human", project_path: APP, projects: [API] },
    });
    expect(refused.isError).toBe(true);
    expect(textOf(refused)).toContain("did not create");

    recordAutomationSession(automation.id, runId, "human");
    const allowed = await client.callTool({
      name: "link_session_project",
      arguments: { session: "human", project_path: APP, projects: [API] },
    });
    expect(allowed.isError).toBeFalsy();
    await client.close();
  });
});
