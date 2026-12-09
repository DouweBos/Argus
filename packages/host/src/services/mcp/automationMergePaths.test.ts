/**
 * One merge check on every path. Whoever the automation caller is — its run's
 * host agent, a teammate conversation, or an agent inside a session it started
 * — and whichever tool merges, red CI is refused.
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

vi.mock("../../main", () => ({ getMainWindow: () => null }));
vi.mock("../session/manager", () => ({
  addRepoRoot: vi.fn(),
  createSession: vi.fn(),
  createHeadSession: vi.fn(),
  deleteSession: vi.fn(async () => {}),
  listSessions: vi.fn(() => []),
}));

const merged = vi.fn(async () => ({ state: "merged" }));
vi.mock("../session/sessionOps", async () => {
  const stub = vi.fn();

  return {
    abortSessionMerge: stub,
    attemptSessionMerge: merged,
    continueSessionMerge: merged,
    getSessionConflicts: stub,
    getSessionBranchDiff: stub,
    getSessionDiff: stub,
    getSessionFullDiff: stub,
    getSessionMergeStatus: stub,
    getSessionStagedDiff: stub,
    getSessionStatus: stub,
    getSessionUntrackedDiff: stub,
    mergeSessionIntoBase: merged,
    readArgusConfig: stub,
    writeSessionFile: stub,
    addRelatedProject: stub,
    pushSessionBranch: stub,
  };
});
vi.mock("./projects", () => ({ ensureRepoRegistered: vi.fn() }));
vi.mock("./projectDiscovery", () => ({
  isGitRepo: vi.fn(() => true),
  collectAllProjects: vi.fn(() => []),
}));

const branchChecksClean = vi.fn<() => Promise<boolean | null>>();
const mergePullRequest = vi.fn(async () => {});
vi.mock("../codeHost/pullRequests", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  branchChecksClean: (...a: unknown[]) => branchChecksClean(...(a as [])),
  getPullRequestDetail: async () => ({
    merged: false,
    state: "OPEN",
    isDraft: false,
    checks: [{ name: "ci", conclusion: "failure" }],
  }),
  mergePullRequest: (...a: unknown[]) => mergePullRequest(...(a as [])),
}));
vi.mock("../codeHost/repos", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  preferredRepoRef: async () => ({ kind: "github", path: "o/r" }),
}));

const { createMcpServer } = await import("./server");
const { automationWorkBlock } = await import("./automationGuards");
const { createAutomation, createRun, resetAutomationCache, updateRun } =
  await import("../automation/manager");
const { resetProposalCache } = await import("../automation/proposals/manager");
const { recordAutomationSession, resetOwnedSessionCache } =
  await import("../automation/ownedSessions");
const { createTeammate } = await import("../teammate/manager");
const { resetTeammateCache } = await import("../teammate/registry");
const { forgetThreadSession, registerThreadSession } =
  await import("../teammate/threadSessions");

const WORK_SESSION_ID = "work-session";

let home: string;
let previousHome: string | undefined;
let repoRoot: string;

function addSession(id: string, kind: Session["kind"], root: string): void {
  appState.sessions.set(id, {
    id,
    kind,
    branch: kind === "worktree" ? "argus/fix" : "",
    display_name: id,
    description: "",
    path: root,
    repo_root: root,
    status: "ready",
    base_branch: "main",
  } as Session);
}

function addAgent(agentId: string, sessionId: string): void {
  appState.agents.set(agentId, {
    agentId,
    sessionId,
    status: "running",
  } as AgentSession);
}

function newAutomation(roots: string[] = [repoRoot]): Automation {
  return createAutomation({
    name: "Land it",
    playbook: "Merge whatever is ready.",
    trigger: { kind: "manual" },
    scope: { repo_roots: roots },
    autonomy: "auto_merge",
    guardrails: { require_clean_ci: true },
  });
}

/** Each kind of automation caller, set up to merge `WORK_SESSION_ID`. */
const CALLERS: Record<string, () => string> = {
  "the run's host agent": () => {
    const automation = newAutomation();
    addSession("host-session", "automation_host", home);
    addAgent("host-agent", "host-session");
    const run = createRun(automation.id, "running", "manual");
    updateRun(run.id, { host_session_id: "host-session" });

    return "host-agent";
  },
  "a teammate conversation": () => {
    const teammate = createTeammate({
      name: "Reviewer",
      scope: { repo_roots: [repoRoot] },
      autonomy: "auto_merge",
      guardrails: { require_clean_ci: true },
    });
    addSession("thread-session", "automation_host", home);
    registerThreadSession("thread-session", teammate.id, "thread-1");
    addAgent("thread-agent", "thread-session");

    return "thread-agent";
  },
  "an agent in a session the automation started": () => {
    const automation = newAutomation();
    recordAutomationSession(automation.id, null, WORK_SESSION_ID);
    addAgent("work-agent", WORK_SESSION_ID);

    return "work-agent";
  },
};

const MERGES: Record<string, Record<string, unknown>> = {
  attempt_merge: { session: WORK_SESSION_ID },
  continue_merge: { session: WORK_SESSION_ID },
  merge_session: { session: WORK_SESSION_ID },
  complete_session: { session: WORK_SESSION_ID },
  merge_pull_request: { number: 12 },
};

async function call(agentId: string, name: string, args: object) {
  const server = createMcpServer(agentId);
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "caller", version: "1.0.0" });
  await client.connect(clientTransport);
  try {
    const result = await client.callTool({
      name,
      arguments: { ...args, project_path: repoRoot, repo_root: repoRoot },
    });
    const content = result.content as { text: string }[];

    return { isError: Boolean(result.isError), text: content[0]?.text ?? "" };
  } finally {
    await client.close();
  }
}

describe("automation merges", () => {
  beforeEach(() => {
    previousHome = process.env.ARGUS_HOME;
    home = fs.mkdtempSync(path.join(os.tmpdir(), "argus-merges-"));
    repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "argus-merges-repo-"));
    process.env.ARGUS_HOME = home;
    fs.writeFileSync(
      path.join(home, "app-settings.json"),
      JSON.stringify({
        version: 1,
        settings: { default_autonomy: "auto_merge" },
      }),
      "utf8",
    );
    resetAutomationCache();
    resetProposalCache();
    resetOwnedSessionCache();
    resetTeammateCache();
    resetHostEventSinks();
    appState.sessions.clear();
    appState.agents.clear();
    appState.repoRoots.clear();
    appState.repoRoots.add(repoRoot);
    addSession(WORK_SESSION_ID, "worktree", repoRoot);
    vi.clearAllMocks();
    branchChecksClean.mockResolvedValue(false);
  });

  afterEach(() => {
    forgetThreadSession("thread-session");
    resetHostEventSinks();
    if (previousHome === undefined) {
      delete process.env.ARGUS_HOME;
    } else {
      process.env.ARGUS_HOME = previousHome;
    }
    fs.rmSync(home, { force: true, recursive: true });
    fs.rmSync(repoRoot, { force: true, recursive: true });
  });

  const CASES = Object.keys(CALLERS).flatMap((caller) =>
    Object.keys(MERGES).map((tool) => [tool, caller] as const),
  );

  it.each(CASES)("refuses %s on red CI from %s", async (tool, caller) => {
    const agentId = CALLERS[caller]!();

    const answer = await call(agentId, tool, MERGES[tool]!);

    expect(answer.isError).toBe(true);
    expect(answer.text).toContain("CI is not green");
    expect(merged).not.toHaveBeenCalled();
    expect(mergePullRequest).not.toHaveBeenCalled();
  });

  it("merges a session once CI is green", async () => {
    branchChecksClean.mockResolvedValue(true);
    const agentId = CALLERS["an agent in a session the automation started"]!();

    expect(
      (await call(agentId, "merge_session", MERGES.merge_session!)).isError,
    ).toBe(false);
    expect(merged).toHaveBeenCalled();
  });

  it("decides create_session by the repo it names, not the run's lowest", () => {
    const low = fs.mkdtempSync(path.join(os.tmpdir(), "argus-merges-low-"));
    fs.writeFileSync(
      path.join(low, ".argus.json"),
      JSON.stringify({ automations: { autonomy_ceiling: "propose" } }),
      "utf8",
    );
    try {
      const automation = newAutomation([repoRoot, low]);
      addSession("host-session", "automation_host", home);
      addAgent("host-agent", "host-session");
      const run = createRun(automation.id, "running", "manual");
      updateRun(run.id, { host_session_id: "host-session" });

      expect(automationWorkBlock("host-agent", repoRoot)).toBeNull();
      expect(automationWorkBlock("host-agent", low)).toContain("propose");
    } finally {
      fs.rmSync(low, { force: true, recursive: true });
    }
  });
});
