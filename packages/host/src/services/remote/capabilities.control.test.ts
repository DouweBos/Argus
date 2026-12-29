/**
 * Capability gating for the control-scoped methods: a "monitor"-only device is
 * denied every write method, a "control" device is allowed, and project
 * creation is never reachable from the wire.
 */

import type { GatewayContext } from "./capabilities";
import type { AgentSession } from "../agent/models";
import type { PairedDevice } from "@argus/account/deviceStore";
import { MethodResult, REMOTE_METHODS } from "@argus/remote-protocol";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@argus/host/bus", () => ({ emitHostEvent: vi.fn() }));
vi.mock("../../state", () => ({
  appState: {
    agents: new Map(),
    agentPendingPermissions: new Map(),
    agentQueues: new Map(),
    sessions: new Map(),
  },
}));
vi.mock("../agent/agentService", () => ({
  respondToPermission: vi.fn(),
  sendAgentMessage: vi.fn(),
  interruptAgent: vi.fn(),
  stopAgent: vi.fn(),
  setAgentModel: vi.fn(),
  setAgentPermissionMode: vi.fn(),
  setAgentEffort: vi.fn(),
  startAgent: vi.fn(async () => ({ agent_id: "a1" })),
}));
vi.mock("../file/operations", () => ({
  listSessionFiles: vi.fn(async () => ["a.ts"]),
  resolveMentionPath: vi.fn(async () => ({ entries: [], resolvedPath: "" })),
}));
vi.mock("../mcp/projectDiscovery", () => ({
  collectAllProjects: vi.fn(() => [{ path: "/repo" }]),
}));
vi.mock("../agent/conversation/actions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  setConversationTitle: vi.fn(),
  rewindAgent: vi.fn(async () => ({
    claude_session_id: null,
    restoredPrompt: "",
  })),
}));
vi.mock("../agent/conversation/forkAt", () => ({
  forkChatAt: vi.fn(async () => ({
    sessionId: "s1",
    agent: { agent_id: "a1" },
  })),
}));
vi.mock("../agent/sideQuestion", () => ({
  askSideQuestion: vi.fn(async () => ({ answer: "it's in foo.ts" })),
}));
vi.mock("../secretRequest/requests", () => ({
  answerSecretRequest: vi.fn(),
}));
vi.mock("../agent/chatHistory", () => ({
  deleteHistoryEntry: vi.fn(),
  searchChatHistory: vi.fn(() => [
    {
      entry: { id: "h1" },
      metaMatch: false,
      messageMatches: [
        {
          role: "user",
          snippet: "fix the bug",
          matchStart: 8,
          matchEnd: 11,
          messageIndex: 0,
        },
      ],
    },
  ]),
  loadConversation: vi.fn(() => null),
  loadHistoryIndex: vi.fn(() =>
    Array.from({ length: 25 }, (_, i) => ({
      id: `h${i}`,
      sessionId: `r${i}`,
      title: `old ${i}`,
      sessionBranch: "feature/x",
      sessionDescription: "",
      messageCount: 2,
      createdAt: 0,
      endedAt: 0,
      ...(i === 0
        ? { model: "haiku", permissionMode: "plan", effort: "low" }
        : {}),
    })),
  ),
}));
vi.mock("../session/manager", () => ({
  listSessions: vi.fn(async () => []),
  createSession: vi.fn(),
  deleteSession: vi.fn(),
  renameSession: vi.fn(),
  renameSessionBranch: vi.fn(),
}));
vi.mock("../session/gitStatus", () => ({
  gitStatus: vi.fn(async () => ({
    branch: "feature/x",
    upstream: null,
    ahead: 2,
    behind: 0,
    dirtyCount: 3,
    stashCount: 0,
    conflictCount: 0,
    inProgress: null,
    detached: false,
    lastFetchAt: null,
  })),
}));
vi.mock("../session/gitBranchOps", () => ({
  gitCheckout: vi.fn(),
  gitCreateBranch: vi.fn(),
  gitDeleteBranch: vi.fn(),
  gitStashAndCheckout: vi.fn(),
  gitDiscardAndCheckout: vi.fn(),
  gitListLocalBranches: vi.fn(async () => [
    {
      name: "main",
      fullName: "refs/heads/main",
      upstream: "origin/main",
      ahead: 0,
      behind: 1,
      isCurrent: true,
      lastCommit: { hash: "abc", subject: "init", author: "a", timestamp: 5 },
    },
  ]),
  gitListRemoteBranches: vi.fn(async () => [
    {
      name: "origin/main",
      remote: "origin",
      branchName: "main",
      lastCommit: null,
    },
    {
      name: "origin/dev",
      remote: "origin",
      branchName: "dev",
      lastCommit: null,
    },
  ]),
}));
vi.mock("../session/sessionOps", () => ({
  listAllBranches: vi.fn(async () => ({
    local: ["feature/x", "main"],
    remote: ["main"],
    originRefs: ["origin/main"],
  })),
  readArgusConfig: vi.fn(() => ({
    protected_branches: ["main"],
    default_base_branch: "",
  })),
  getSessionBranchDiff: vi.fn(async () => "diff --git a b"),
  getSessionFullDiff: vi.fn(async () => "diff --git HEAD"),
  getSessionUntrackedDiff: vi.fn(async () => "diff --git new"),
  pushSessionBranch: vi.fn(),
}));
vi.mock("../integrations/issueStart", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  prepareIssueStart: vi.fn(
    async ({ ref }: { ref: string }, prompt: string) => ({
      branch: "eng-1-fix-login",
      description: `${ref} Fix login`,
      linkedIssue: {
        source: "linear",
        identifier: ref,
        title: "Fix login",
        url: "https://linear.app/x/issue/ENG-1",
      },
      designRefs: [],
      prompt: `## ENG-1\n\n${prompt || "Work on this issue."}`,
      images: [{ data: "aGk=", media_type: "image/png" }],
    }),
  ),
}));
vi.mock("../agent/warmPolicy", () => ({ setViewingSession: vi.fn() }));
vi.mock("../agent/sessionAccountPin", () => ({
  pinSessionAccount: vi.fn(() => null),
}));
vi.mock("../agent/pins/pins", () => ({
  isPinned: () => false,
  pinForHistory: () => undefined,
  setAgentPinned: vi.fn((_id: string, pinned: boolean) => ({ pinned })),
  setHistoryPinned: vi.fn((_r: string, _h: string, pinned: boolean) => ({
    pinned,
  })),
}));
vi.mock("../agent/startOptions", () => ({
  getStartOptions: vi.fn(async () => ({
    slashCommands: [{ name: "review", description: "", argumentHint: "" }],
    models: [{ value: "opus", displayName: "Opus", description: "" }],
  })),
}));
vi.mock("../llm/registry", () => ({
  getRunnerById: vi.fn((id: string) =>
    id === "codex" ? { id: "codex" } : null,
  ),
}));

const { appState } = await import("../../state");
const { dispatch } = await import("./capabilities");
const { setViewingSession } = vi.mocked(await import("../agent/warmPolicy"));
const { pinSessionAccount } = vi.mocked(
  await import("../agent/sessionAccountPin"),
);
const { sendAgentMessage, startAgent, stopAgent } = vi.mocked(
  await import("../agent/agentService"),
);
const { getSessionFullDiff, getSessionBranchDiff } = vi.mocked(
  await import("../session/sessionOps"),
);
const { gitCheckout, gitCreateBranch, gitDeleteBranch, gitStashAndCheckout } =
  vi.mocked(await import("../session/gitBranchOps"));
const { GitError } = await import("../session/gitError");
const { rewindAgent, setConversationTitle } = vi.mocked(
  await import("../agent/conversation/actions"),
);
const { forkChatAt } = vi.mocked(await import("../agent/conversation/forkAt"));
const { askSideQuestion } = vi.mocked(await import("../agent/sideQuestion"));
const { deleteHistoryEntry } = vi.mocked(await import("../agent/chatHistory"));
const { answerSecretRequest } = vi.mocked(
  await import("../secretRequest/requests"),
);
const { setAgentPinned, setHistoryPinned } = vi.mocked(
  await import("../agent/pins/pins"),
);

/** Every `startAgent` override past the session id, left unset. */
const SPAWN_DEFAULTS = Array<undefined>(9).fill(undefined);

function makeCtx(capabilities: PairedDevice["capabilities"]): GatewayContext {
  return {
    device: {
      device_id: "dev-1",
      label: "Phone",
      dev_static_pub: "",
      capabilities,
      created_at: 0,
      last_seen: null,
    },
    connectionId: "conn-1",
    outstandingPermissions: new Set(),
  };
}

const CONTROL_METHODS = [
  "agents.send",
  "agents.interrupt",
  "agents.stop",
  "agents.set_title",
  "agents.set_model",
  "agents.set_permission_mode",
  "agents.set_effort",
  "agents.set_pinned",
  "agents.spawn",
  "sessions.create",
  "sessions.delete",
  "sessions.rename",
  "sessions.rename_branch",
  "sessions.retry_setup",
  "sessions.mark_ready",
  "sessions.checkout",
  "sessions.create_branch",
  "sessions.delete_branch",
  "sessions.merge_branch",
  "sessions.rebase_current",
  "sessions.push_branch",
  "sessions.pull",
  "sessions.rename_local_branch",
  "sessions.pin_branch",
  "sessions.files",
  "sessions.resolve_mention_path",
  "files.read",
  "files.read_bytes",
  "files.read_range",
  "files.search",
  "files.search_cancel",
  "agents.capabilities",
  "agents.rewind",
  "agents.fork",
  "agents.ask_side",
  "agents.history_delete",
  "permission.respond",
  "secret.respond",
] as const;

describe("control capability gating", () => {
  beforeEach(() => {
    sendAgentMessage.mockClear();
    startAgent.mockClear();
    stopAgent.mockClear();
    getSessionFullDiff.mockClear();
    getSessionBranchDiff.mockClear();
    gitCheckout.mockClear();
    gitCreateBranch.mockClear();
    gitDeleteBranch.mockClear();
    gitStashAndCheckout.mockClear();
    appState.sessions.clear();
    appState.sessions.set("s1", {
      id: "s1",
      base_branch: "main",
    } as never);
    appState.agentQueues.clear();
    appState.agentPendingPermissions.clear();
    appState.agents.clear();
    appState.agents.set("a1", {
      agentId: "a1",
      sessionId: "s1",
      status: "idle",
      inflightPrompts: 0,
      model: "m",
      permissionMode: "auto",
      parentAgentId: null,
      createdAt: 0,
      runner: {
        id: "claude-code",
        capabilities: () => ({ supportsMidTurnMessages: true }),
      },
      handle: {
        initializeResponse: () => ({
          models: [],
          commands: [],
          agents: [],
          output_style: "default",
          available_output_styles: [],
          account: {},
        }),
      },
    } as unknown as AgentSession);
  });

  it("denies every control method for a monitor-only device", async () => {
    const ctx = makeCtx(["monitor"]);
    for (const method of CONTROL_METHODS) {
      await expect(dispatch(method, { agent_id: "a1" }, ctx)).rejects.toThrow(
        /capability/,
      );
    }
    expect(sendAgentMessage).not.toHaveBeenCalled();
  });

  it("allows a control device to send a message", async () => {
    const ctx = makeCtx(["monitor", "control"]);
    await dispatch("agents.send", { agent_id: "a1", message: "hi" }, ctx);
    expect(sendAgentMessage).toHaveBeenCalledWith(
      "a1",
      "hi",
      undefined,
      expect.anything(),
    );
  });

  it("joins a running turn, like a message typed in the terminal", async () => {
    const ctx = makeCtx(["monitor", "control"]);
    appState.agents.get("a1")!.status = "running";

    const res = await dispatch(
      "agents.send",
      { agent_id: "a1", message: "also check the PRs" },
      ctx,
    );

    expect(res).not.toMatchObject({ queued: true });
    expect(sendAgentMessage).toHaveBeenCalledWith(
      "a1",
      "also check the PRs",
      undefined,
      expect.objectContaining({ steer: true }),
    );
    expect(appState.agentQueues.get("a1") ?? []).toHaveLength(0);
  });

  it("joins the turn between tool calls, whatever the CLI reports", async () => {
    const ctx = makeCtx(["monitor", "control"]);
    // The CLI flips to idle between tool calls, so status alone says nothing.
    appState.agents.get("a1")!.inflightPrompts = 1;

    await dispatch(
      "agents.send",
      { agent_id: "a1", message: "also check the PRs" },
      ctx,
    );

    expect(sendAgentMessage).toHaveBeenCalledWith(
      "a1",
      "also check the PRs",
      undefined,
      expect.objectContaining({ steer: true }),
    );
  });

  it("queues what the client asks to send after the turn", async () => {
    const ctx = makeCtx(["monitor", "control"]);
    appState.agents.get("a1")!.status = "running";

    await dispatch(
      "agents.queue_add",
      { agent_id: "a1", message: "after this" },
      ctx,
    );

    expect(sendAgentMessage).not.toHaveBeenCalled();
    expect(appState.agentQueues.get("a1")).toHaveLength(1);
  });

  it("still queues while the agent waits on a question", async () => {
    const ctx = makeCtx(["monitor", "control"]);
    appState.agents.get("a1")!.status = "running";
    appState.agents.get("a1")!.inflightPrompts = 1;
    appState.agentPendingPermissions.set(
      "a1",
      new Map([
        [
          "t1",
          { tool_use_id: "t1", tool_name: "AskUserQuestion", tool_input: {} },
        ],
      ]) as never,
    );

    await dispatch(
      "agents.send",
      { agent_id: "a1", message: "the red one" },
      ctx,
    );

    // The question has its own form; typing here is a message for the turn
    // after this one, not the answer.
    expect(sendAgentMessage).not.toHaveBeenCalled();
    expect(appState.agentQueues.get("a1")).toHaveLength(1);
  });

  it("keeps a send behind anything already queued", async () => {
    const ctx = makeCtx(["monitor", "control"]);
    appState.agentQueues.set("a1", [
      { id: "q1", text: "first", queued_at: 0 },
    ] as never);

    await dispatch("agents.send", { agent_id: "a1", message: "second" }, ctx);

    expect(sendAgentMessage).not.toHaveBeenCalled();
    expect(
      (appState.agentQueues.get("a1") as { text: string }[]).map((m) => m.text),
    ).toEqual(["first", "second"]);
  });

  it("allows a control device to spawn an agent", async () => {
    const ctx = makeCtx(["monitor", "control"]);
    const res = (await dispatch("agents.spawn", { session_id: "s1" }, ctx)) as {
      agent: { agent_id: string };
    };
    expect(startAgent).toHaveBeenCalledWith("s1", ...SPAWN_DEFAULTS);
    expect(res.agent.agent_id).toBe("a1");
  });

  it("spawns on the runner the client picked", async () => {
    const ctx = makeCtx(["monitor", "control"]);
    await dispatch(
      "agents.spawn",
      { session_id: "s1", runner_id: "codex" },
      ctx,
    );
    expect(startAgent).toHaveBeenCalledWith(
      "s1",
      ...SPAWN_DEFAULTS.slice(1),
      "codex",
    );
  });

  it("pins the session to the picked account before spawning", async () => {
    const ctx = makeCtx(["monitor", "control"]);
    await dispatch(
      "agents.spawn",
      { session_id: "s1", claude_account_id: "side" },
      ctx,
    );
    expect(pinSessionAccount).toHaveBeenCalledWith("s1", "side");
    expect(pinSessionAccount.mock.invocationCallOrder[0]).toBeLessThan(
      startAgent.mock.invocationCallOrder[0],
    );
  });

  it("an empty account follows the default; no account leaves the pin", async () => {
    const ctx = makeCtx(["monitor", "control"]);
    await dispatch(
      "agents.spawn",
      { session_id: "s1", claude_account_id: "" },
      ctx,
    );
    expect(pinSessionAccount).toHaveBeenCalledWith("s1", null);
    pinSessionAccount.mockClear();
    await dispatch("agents.spawn", { session_id: "s1" }, ctx);
    expect(pinSessionAccount).not.toHaveBeenCalled();
  });

  it("refuses a runner this computer no longer has", async () => {
    const ctx = makeCtx(["monitor", "control"]);
    await expect(
      dispatch("agents.spawn", { session_id: "s1", runner_id: "gone" }, ctx),
    ).rejects.toThrow(/unknown runner gone/);
    expect(startAgent).not.toHaveBeenCalled();
  });

  it("lists every stopped agent the history kept, like the desktop does", async () => {
    const ctx = makeCtx(["monitor", "control"]);
    const all = (await dispatch(
      "agents.stopped",
      { repo_root: "/repo" },
      ctx,
    )) as { agents: unknown[] };
    const capped = (await dispatch(
      "agents.stopped",
      { repo_root: "/repo", limit: 5 },
      ctx,
    )) as { agents: unknown[] };

    expect(all.agents).toHaveLength(25);
    expect(capped.agents).toHaveLength(5);
    // What a resume starts the new agent on.
    expect(all.agents[0]).toMatchObject({
      model: "haiku",
      permission_mode: "plan",
      effort: "low",
    });
  });

  it("rewinds to an edited message", async () => {
    const ctx = makeCtx(["monitor", "control"]);
    await dispatch(
      "agents.rewind",
      { agent_id: "a1", message_id: "m1", text: "try again" },
      ctx,
    );
    expect(rewindAgent).toHaveBeenCalledWith("a1", "m1", {
      resend: { text: "try again" },
    });
  });

  it("forks a chat into a new agent and returns where it went", async () => {
    const ctx = makeCtx(["monitor", "control"]);
    const res = MethodResult["agents.fork"].parse(
      await dispatch(
        "agents.fork",
        {
          agent_id: "a1",
          message_id: "m1",
          into: "session",
          description: "try it",
        },
        ctx,
      ),
    );
    expect(forkChatAt).toHaveBeenCalledWith("a1", "m1", "session", {
      description: "try it",
      branch: undefined,
    });
    expect(res.session_id).toBe("s1");
    expect(res.agent.agent_id).toBe("a1");
  });

  it("answers a side question without touching the agent", async () => {
    const ctx = makeCtx(["monitor", "control"]);
    const res = MethodResult["agents.ask_side"].parse(
      await dispatch(
        "agents.ask_side",
        { agent_id: "a1", question: "where is it?" },
        ctx,
      ),
    );
    expect(askSideQuestion).toHaveBeenCalledWith("a1", "where is it?");
    expect(res.answer).toBe("it's in foo.ts");
    expect(sendAgentMessage).not.toHaveBeenCalled();
  });

  it("searches and deletes saved chats", async () => {
    const ctx = makeCtx(["monitor", "control"]);
    const found = MethodResult["agents.history_search"].parse(
      await dispatch(
        "agents.history_search",
        { repo_root: "/repo", query: "bug" },
        ctx,
      ),
    );
    expect(found.results).toEqual([
      {
        history_id: "h1",
        message_matches: [
          {
            role: "user",
            snippet: "fix the bug",
            match_start: 8,
            match_end: 11,
          },
        ],
      },
    ]);
    await dispatch(
      "agents.history_delete",
      { repo_root: "/repo", history_id: "h1" },
      ctx,
    );
    expect(deleteHistoryEntry).toHaveBeenCalledWith("/repo", "h1");
  });

  it("pins an agent or a saved chat for a control device", async () => {
    const ctx = makeCtx(["monitor", "control"]);
    const res = MethodResult["agents.set_pinned"].parse(
      await dispatch(
        "agents.set_pinned",
        { agent_id: "a1", pinned: true },
        ctx,
      ),
    );
    expect(res.pinned).toBe(true);
    expect(setAgentPinned).toHaveBeenCalledWith("a1", true, "remote");

    await dispatch(
      "agents.set_pinned",
      { repo_root: "/repo", history_id: "h1", pinned: false },
      ctx,
    );
    expect(setHistoryPinned).toHaveBeenCalledWith(
      "/repo",
      "h1",
      false,
      "remote",
    );
    await expect(
      dispatch("agents.set_pinned", { pinned: true }, ctx),
    ).rejects.toThrow(/needs an agent_id/);
  });

  it("allows a control device to stop an agent", async () => {
    const ctx = makeCtx(["monitor", "control"]);
    await dispatch("agents.stop", { agent_id: "a1" }, ctx);
    expect(stopAgent).toHaveBeenCalledWith("a1");
  });

  it("renames an agent for a control device", async () => {
    const ctx = makeCtx(["monitor", "control"]);
    await dispatch(
      "agents.set_title",
      { agent_id: "a1", title: " Fix login " },
      ctx,
    );
    expect(setConversationTitle).toHaveBeenCalledWith("a1", "Fix login");
  });

  it("switches branch for a control device", async () => {
    const ctx = makeCtx(["monitor", "control"]);
    const res = MethodResult["sessions.checkout"].parse(
      await dispatch(
        "sessions.checkout",
        { session_id: "s1", branch: "dev" },
        ctx,
      ),
    );
    expect(gitCheckout).toHaveBeenCalledWith("s1", { branch: "dev" });
    expect(res.accepted).toBe(true);
  });

  it("reports a dirty tree back instead of failing the checkout", async () => {
    gitCheckout.mockRejectedValueOnce(
      new GitError(
        "dirty-working-tree",
        "Working tree has uncommitted changes",
      ),
    );
    const res = MethodResult["sessions.checkout"].parse(
      await dispatch(
        "sessions.checkout",
        { session_id: "s1", branch: "dev" },
        makeCtx(["monitor", "control"]),
      ),
    );
    expect(res).toEqual({ accepted: false, blocked_by: "dirty" });
  });

  it("stashes when the client retries with a dirty strategy", async () => {
    await dispatch(
      "sessions.checkout",
      { session_id: "s1", branch: "dev", dirty: "stash" },
      makeCtx(["monitor", "control"]),
    );
    expect(gitStashAndCheckout).toHaveBeenCalledWith("s1", { branch: "dev" });
  });

  it("creates a branch and checks it out by default", async () => {
    await dispatch(
      "sessions.create_branch",
      { session_id: "s1", name: "feature/y", start_point: "main" },
      makeCtx(["monitor", "control"]),
    );
    expect(gitCreateBranch).toHaveBeenCalledWith("s1", {
      name: "feature/y",
      startPoint: "main",
      checkout: true,
    });
  });

  it("deletes a branch", async () => {
    const res = MethodResult["sessions.delete_branch"].parse(
      await dispatch(
        "sessions.delete_branch",
        { session_id: "s1", name: "old" },
        makeCtx(["monitor", "control"]),
      ),
    );
    expect(gitDeleteBranch).toHaveBeenCalledWith("s1", {
      name: "old",
      force: undefined,
    });
    expect(res.accepted).toBe(true);
  });

  it("asks before dropping unmerged commits instead of failing", async () => {
    gitDeleteBranch.mockRejectedValueOnce(
      new GitError("unknown", "error: the branch 'old' is not fully merged"),
    );
    const res = MethodResult["sessions.delete_branch"].parse(
      await dispatch(
        "sessions.delete_branch",
        { session_id: "s1", name: "old" },
        makeCtx(["monitor", "control"]),
      ),
    );
    expect(res).toEqual({ accepted: false, blocked_by: "unmerged" });
  });

  it("never exposes project creation on the wire", () => {
    expect("projects.create" in REMOTE_METHODS).toBe(false);
  });
});

describe("read-only changes review (monitor scope)", () => {
  beforeEach(() => {
    getSessionFullDiff.mockClear();
    getSessionBranchDiff.mockClear();
    appState.sessions.clear();
    appState.sessions.set("s1", { id: "s1", base_branch: "main" } as never);
  });

  it("lists local branches plus remote-only ones for monitor", async () => {
    const res = MethodResult["sessions.branches"].parse(
      await dispatch(
        "sessions.branches",
        { session_id: "s1" },
        makeCtx(["monitor"]),
      ),
    );
    expect(res.branches).toEqual([
      {
        name: "main",
        scope: "local",
        is_current: true,
        pinned: false,
        upstream: "origin/main",
        ahead: 0,
        behind: 1,
        last_commit_subject: "init",
        last_commit_at: 5,
      },
      {
        name: "dev",
        scope: "remote",
        remote: "origin",
        is_current: false,
        ahead: 0,
        behind: 0,
      },
    ]);
  });

  it("git_status is allowed for monitor and maps to snake_case", async () => {
    const res = MethodResult["sessions.git_status"].parse(
      await dispatch(
        "sessions.git_status",
        { session_id: "s1" },
        makeCtx(["monitor"]),
      ),
    );
    expect(res.status.branch).toBe("feature/x");
    expect(res.status.ahead).toBe(2);
    expect(res.status.dirty_count).toBe(3);
  });

  it("diff defaults to branch and switches to working", async () => {
    const ctx = makeCtx(["monitor"]);
    await dispatch("sessions.diff", { session_id: "s1" }, ctx);
    expect(getSessionBranchDiff).toHaveBeenCalledWith("s1", {});
    await dispatch("sessions.diff", { session_id: "s1", mode: "working" }, ctx);
    expect(getSessionFullDiff).toHaveBeenCalledWith("s1");
  });

  it("diff lists untracked files after the tracked ones", async () => {
    const ctx = makeCtx(["monitor"]);
    const branch = MethodResult["sessions.diff"].parse(
      await dispatch("sessions.diff", { session_id: "s1" }, ctx),
    );
    expect(branch.diff).toBe("diff --git a bdiff --git new");
    const working = MethodResult["sessions.diff"].parse(
      await dispatch(
        "sessions.diff",
        { session_id: "s1", mode: "working" },
        ctx,
      ),
    );
    expect(working.diff).toBe("diff --git HEADdiff --git new");
  });
});

describe("projects.base_branches", () => {
  it("reads a known project's branches and base preference", async () => {
    const res = MethodResult["projects.base_branches"].parse(
      await dispatch(
        "projects.base_branches",
        { repo_root: "/repo" },
        makeCtx(["monitor"]),
      ),
    );
    expect(res).toEqual({
      local: ["feature/x", "main"],
      origin_refs: ["origin/main"],
      protected_branches: ["main"],
      default_base_branch: null,
    });
  });

  it("refuses a repo that isn't a project", async () => {
    await expect(
      dispatch(
        "projects.base_branches",
        { repo_root: "/elsewhere" },
        makeCtx(["monitor"]),
      ),
    ).rejects.toThrow();
  });
});

describe("sessions.create with a prompt", () => {
  it("starts the agent on the host once setup finishes", async () => {
    const { createSession } = vi.mocked(await import("../session/manager"));
    createSession.mockResolvedValueOnce({
      id: "s2",
      status: "initializing",
    } as never);
    appState.sessions.set("s2", { id: "s2", status: "initializing" } as never);

    await dispatch(
      "sessions.create",
      {
        repo_root: "/repo",
        branch: "",
        description: "Implement the plan",
        prompt: "Implement the plan",
      },
      makeCtx(["monitor", "control"]),
    );
    // The client is gone by now; the host must not need it to finish.
    expect(startAgent).not.toHaveBeenCalled();

    appState.sessions.set("s2", { id: "s2", status: "ready" } as never);
    await vi.waitFor(() =>
      expect(sendAgentMessage).toHaveBeenCalledWith("a1", "Implement the plan"),
    );
    expect(vi.mocked(startAgent).mock.calls[0]?.[0]).toBe("s2");
  });

  it("hands the prompted agent the images sent with it", async () => {
    const { createSession } = vi.mocked(await import("../session/manager"));
    createSession.mockResolvedValueOnce({ id: "s6", status: "ready" } as never);
    appState.sessions.set("s6", { id: "s6", status: "ready" } as never);
    const images = [{ data: "aGk=", media_type: "image/png" }];

    await dispatch(
      "sessions.create",
      {
        repo_root: "/repo",
        branch: "",
        description: "",
        prompt: "fix this layout",
        images,
      },
      makeCtx(["monitor", "control"]),
    );

    await vi.waitFor(() =>
      expect(sendAgentMessage).toHaveBeenCalledWith(
        "a1",
        "fix this layout",
        images,
      ),
    );
  });

  it("names the session from the prompt when the description is empty", async () => {
    const { createSession } = vi.mocked(await import("../session/manager"));
    createSession.mockResolvedValueOnce({ id: "s5", status: "ready" } as never);

    await dispatch(
      "sessions.create",
      {
        repo_root: "/repo",
        branch: "",
        description: "",
        prompt: "reply with just hi",
      },
      makeCtx(["monitor", "control"]),
    );

    expect(createSession.mock.calls.at(-1)?.[2]).toBe("reply with just hi");
  });

  it("starts that agent on the model, mode and runner the phone picked", async () => {
    const { createSession } = vi.mocked(await import("../session/manager"));
    createSession.mockResolvedValueOnce({
      id: "s3",
      status: "ready",
    } as never);
    appState.sessions.set("s3", { id: "s3", status: "ready" } as never);

    await dispatch(
      "sessions.create",
      {
        repo_root: "/repo",
        branch: "",
        description: "Fix the test",
        prompt: "Fix the test",
        model: "opus",
        permission_mode: "plan",
      },
      makeCtx(["monitor", "control"]),
    );

    const call = () =>
      vi.mocked(startAgent).mock.calls.find((c) => c[0] === "s3");
    await vi.waitFor(() => expect(call()).toBeDefined());
    expect(call()?.slice(0, 3)).toEqual(["s3", "opus", "plan"]);
  });

  it("branches a linear issue on its own branch and hands the agent its context", async () => {
    const { createSession } = vi.mocked(await import("../session/manager"));
    createSession.mockResolvedValueOnce({
      id: "s4",
      status: "ready",
    } as never);
    appState.sessions.set("s4", { id: "s4", status: "ready" } as never);

    await dispatch(
      "sessions.create",
      {
        repo_root: "/repo",
        branch: "ignored",
        description: "ignored",
        linear_issue: "ENG-1",
      },
      makeCtx(["monitor", "control"]),
    );

    const call = createSession.mock.calls.at(-1) ?? [];
    expect(call.slice(0, 3)).toEqual([
      "/repo",
      "eng-1-fix-login",
      "ENG-1 Fix login",
    ]);
    expect(call[6]).toMatchObject({
      linkedIssue: { identifier: "ENG-1" },
      designRefs: [],
    });
    await vi.waitFor(() =>
      expect(sendAgentMessage).toHaveBeenCalledWith(
        "a1",
        "## ENG-1\n\nWork on this issue.",
        [{ data: "aGk=", media_type: "image/png" }],
      ),
    );
  });

  it("reads a GitHub issue in the session's own repository", async () => {
    const { prepareIssueStart } = await import("../integrations/issueStart");
    const { createSession } = vi.mocked(await import("../session/manager"));
    createSession.mockResolvedValueOnce({ id: "s5", status: "ready" } as never);
    appState.sessions.set("s5", { id: "s5", status: "ready" } as never);

    await dispatch(
      "sessions.create",
      { repo_root: "/repo", branch: "", description: "", github_issue: "#42" },
      makeCtx(["monitor", "control"]),
    );

    expect(vi.mocked(prepareIssueStart)).toHaveBeenLastCalledWith(
      { source: "github", ref: "#42", repoRoot: "/repo" },
      "",
    );
  });

  it("refuses a permission mode the phone may not grant", async () => {
    await expect(
      dispatch(
        "sessions.create",
        {
          repo_root: "/repo",
          branch: "",
          description: "x",
          prompt: "x",
          permission_mode: "trusted",
        },
        makeCtx(["monitor", "control"]),
      ),
    ).rejects.toThrow();
  });
});

describe("sessions.viewing", () => {
  beforeEach(() => setViewingSession.mockClear());

  it("warms the session a control device looks at", async () => {
    await dispatch(
      "sessions.viewing",
      { session_id: "s1", runner_id: "codex" },
      makeCtx(["monitor", "control"]),
    );

    expect(setViewingSession).toHaveBeenCalledWith("s1", {
      runnerId: "codex",
      local: false,
    });
  });

  it("ignores a monitor-only device and a huddle guest", async () => {
    await dispatch(
      "sessions.viewing",
      { session_id: "s1" },
      makeCtx(["monitor"]),
    );
    await dispatch(
      "sessions.viewing",
      { session_id: "s1" },
      {
        ...makeCtx(["monitor", "control"]),
        scope: { agent_ids: [], device_keys: [] },
      },
    );

    expect(setViewingSession).not.toHaveBeenCalled();
  });
});

describe("sessions.start_options", () => {
  it("answers in the input pickers' shape", async () => {
    appState.sessions.set("s1", { id: "s1", repo_root: "/repo" } as never);

    const result = await dispatch(
      "sessions.start_options",
      { session_id: "s1" },
      makeCtx(["monitor", "control"]),
    );

    expect(result).toEqual({
      capabilities: {
        commands: [{ name: "review", description: "", argumentHint: "" }],
        models: [{ value: "opus", displayName: "Opus", description: "" }],
        agents: [],
      },
    });
  });

  it("is control-only", async () => {
    await expect(
      dispatch(
        "sessions.start_options",
        { session_id: "s1" },
        makeCtx(["monitor"]),
      ),
    ).rejects.toMatchObject({ code: "capability_denied" });
  });

  describe("secret.respond", () => {
    it("hands the value to the request this device was shown", async () => {
      const ctx = makeCtx(["monitor", "control"]);
      ctx.outstandingPermissions.add("a1::t1");
      await dispatch(
        "secret.respond",
        { agent_id: "a1", tool_use_id: "t1", value: "1234" },
        ctx,
      );
      expect(answerSecretRequest).toHaveBeenCalledWith(
        "a1",
        "t1",
        "1234",
        undefined,
      );
      expect(ctx.outstandingPermissions.has("a1::t1")).toBe(false);
    });

    it("declines without a value", async () => {
      const ctx = makeCtx(["monitor", "control"]);
      ctx.outstandingPermissions.add("a1::t1");
      await dispatch(
        "secret.respond",
        { agent_id: "a1", tool_use_id: "t1" },
        ctx,
      );
      expect(answerSecretRequest).toHaveBeenCalledWith(
        "a1",
        "t1",
        null,
        undefined,
      );
    });

    it("passes feedback on with a decline", async () => {
      const ctx = makeCtx(["monitor", "control"]);
      ctx.outstandingPermissions.add("a1::t1");
      await dispatch(
        "secret.respond",
        { agent_id: "a1", tool_use_id: "t1", feedback: "Wrong code" },
        ctx,
      );
      expect(answerSecretRequest).toHaveBeenCalledWith(
        "a1",
        "t1",
        null,
        "Wrong code",
      );
    });

    it("refuses a prompt it never forwarded, and any huddle guest", async () => {
      answerSecretRequest.mockClear();
      const ctx = makeCtx(["monitor", "control"]);
      await expect(
        dispatch(
          "secret.respond",
          { agent_id: "a1", tool_use_id: "t1", value: "x" },
          ctx,
        ),
      ).rejects.toThrow(/no such outstanding prompt/);
      const guest = makeCtx(["monitor", "control"]);
      guest.outstandingPermissions.add("a1::t1");
      guest.scope = { agent_ids: ["a1"], device_keys: [] };
      await expect(
        dispatch(
          "secret.respond",
          { agent_id: "a1", tool_use_id: "t1", value: "x" },
          guest,
        ),
      ).rejects.toMatchObject({ code: "capability_denied" });
      expect(answerSecretRequest).not.toHaveBeenCalled();
    });
  });
});

describe("git failures over the wire", () => {
  it("keep their kind and recovery, so clients can offer the fix", async () => {
    const { pushSessionBranch } = vi.mocked(
      await import("../session/sessionOps"),
    );
    pushSessionBranch.mockRejectedValueOnce(
      new GitError("non-fast-forward", "Push rejected", {
        stderr: "! [rejected] (fetch first)",
        recovery: "pull-then-push",
      }),
    );
    appState.sessions.set("s1", { id: "s1" } as never);

    await expect(
      dispatch("sessions.push", { session_id: "s1" }, makeCtx(["control"])),
    ).rejects.toMatchObject({
      data: {
        __gitError: true,
        kind: "non-fast-forward",
        recovery: "pull-then-push",
      },
    });
  });
});
