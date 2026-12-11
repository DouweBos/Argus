import { beforeEach, describe, expect, it, vi } from "vitest";

const startAgent = vi.fn();
const sendAgentMessage = vi.fn();
const submitAgentMessage = vi.fn(async (..._args: unknown[]) => ({
  queued: true,
}));
const createSession = vi.fn(async (..._args: unknown[]) => ({ id: "s1" }));
const waitForSessionReady = vi.fn();
const emitHostEvent = vi.fn();
const resolveProposalLanding = vi.fn();
const adoptAutomationSession = vi.fn();
const recordAutomationSession = vi.fn();
const telemetry = vi.fn();

vi.mock("@argus/host/bus", () => ({
  emitHostEvent: (...args: unknown[]) => emitHostEvent(...args),
}));

vi.mock("../../agent/agentService", () => ({
  sendAgentMessage: (...args: unknown[]) => sendAgentMessage(...args),
  startAgent: (...args: unknown[]) => startAgent(...args),
}));
vi.mock("../../agent/conversation/actions", () => ({
  submitAgentMessage: (...args: unknown[]) => submitAgentMessage(...args),
}));
vi.mock("./landing", () => ({
  resolveProposalLanding: (...args: unknown[]) =>
    resolveProposalLanding(...args),
}));
vi.mock("../ownedSessions", () => ({
  adoptAutomationSession: (...args: unknown[]) =>
    adoptAutomationSession(...args),
  automationOwningSession: () => null,
  recordAutomationSession: (...args: unknown[]) =>
    recordAutomationSession(...args),
}));
vi.mock("../../mcp/projects", () => ({ ensureRepoRegistered: vi.fn() }));
vi.mock("../../session/manager", () => ({
  createSession: (...args: unknown[]) => createSession(...args),
}));
vi.mock("../../session/waitForReady", () => ({
  waitForSessionReady: (...args: unknown[]) => waitForSessionReady(...args),
}));
vi.mock("../manager", () => ({ getAutomation: () => null }));
vi.mock("../../telemetry/telemetry", () => ({
  capture: (...args: unknown[]) => telemetry(...args),
}));

const { createProposal, requireProposal, resetProposalCache } =
  await import("./manager");
const { acceptProposal } = await import("./accept");
const { appState } = await import("../../../state");

describe("acceptProposal", () => {
  beforeEach(() => {
    resetProposalCache();
    vi.clearAllMocks();
    appState.agents.clear();
    resolveProposalLanding.mockResolvedValue({ kind: "new_branch" });
    waitForSessionReady.mockRejectedValue(
      "Session s1 failed to initialize: mise.toml is not trusted",
    );
  });

  const propose = () =>
    createProposal({
      run_id: "r1",
      automation_id: "a1",
      title: "Scroll the search pivot row",
      summary: "Scroll it before focusing.",
      confidence: 0.9,
      rationale: "Focus lands offscreen.",
      recommended_action: "review",
      repo_root: "/src/app",
    });

  it("puts the starting prompt in the transcript", async () => {
    waitForSessionReady.mockResolvedValue(undefined);
    startAgent.mockResolvedValue({ agent_id: "ag1", session_id: "s1" });

    await acceptProposal(propose().id);

    const bubble = emitHostEvent.mock.calls.find(
      ([channel]) => channel === "agent:remote-message:ag1",
    );
    expect(bubble?.[1]).toMatchObject({ author: "Automation" });
    expect((bubble?.[1] as { message: string }).message).toContain(
      "Scroll the search pivot row",
    );
  });

  it("releases the proposal when its session fails to set up", async () => {
    const proposal = propose();

    await expect(acceptProposal(proposal.id)).rejects.toMatch("not trusted");

    expect(startAgent).not.toHaveBeenCalled();
    expect(requireProposal(proposal.id).session_id).toBeNull();
    expect(requireProposal(proposal.id).status).toBe("pending");
    expect(requireProposal(proposal.id).start_stage).toBeNull();
    expect(requireProposal(proposal.id).start_error).toContain("not trusted");
  });

  it("creates a new branch when the work has none", async () => {
    waitForSessionReady.mockResolvedValue(undefined);
    startAgent.mockResolvedValue({ agent_id: "ag1", session_id: "s1" });

    await acceptProposal(propose().id);

    expect(createSession.mock.calls[0]?.slice(0, 4)).toEqual([
      "/src/app",
      "Scroll the search pivot row",
      "Scroll it before focusing.",
      false,
    ]);
    expect(telemetry).toHaveBeenCalledWith("proposal_started", {
      landed: "new_branch",
      auto_started: false,
    });
  });

  it("opens a session on the existing branch", async () => {
    resolveProposalLanding.mockResolvedValue({
      kind: "existing_branch",
      branch: "fix-ci",
    });
    waitForSessionReady.mockResolvedValue(undefined);
    startAgent.mockResolvedValue({ agent_id: "ag1", session_id: "s1" });

    await acceptProposal(propose().id, { status: "auto_started" });

    expect(createSession.mock.calls[0]?.slice(0, 4)).toEqual([
      "/src/app",
      "fix-ci",
      "Scroll it before focusing.",
      true,
    ]);
    expect(recordAutomationSession).toHaveBeenCalledWith("a1", "r1", "s1");
    const brief = sendAgentMessage.mock.calls[0]?.[1] as string;
    expect(brief).toContain("leave the push to the user");
    expect(brief).toContain("Never force-push");
  });

  it("queues the brief for the live agent of the session on the branch", async () => {
    resolveProposalLanding.mockResolvedValue({
      kind: "existing_session",
      session: { id: "mine", repo_root: "/src/app", branch: "fix-ci" },
    });
    appState.agents.set("busy", {
      agentId: "busy",
      sessionId: "mine",
      status: "running",
      parentAgentId: null,
      createdAt: 1,
    } as never);
    const proposal = propose();

    const result = await acceptProposal(proposal.id, {
      status: "auto_started",
    });

    expect(createSession).not.toHaveBeenCalled();
    expect(startAgent).not.toHaveBeenCalled();
    expect(submitAgentMessage).toHaveBeenCalledWith(
      "busy",
      expect.objectContaining({ author: "Automation" }),
      { whenBusy: "after_turn" },
    );
    expect(result).toMatchObject({ session_id: "mine", agent_id: "busy" });
    expect(requireProposal(proposal.id)).toMatchObject({
      status: "auto_started",
      session_id: "mine",
      agent_id: "busy",
      start_stage: null,
    });
    // The user's session stays theirs, and its spend is not the run's.
    expect(adoptAutomationSession).toHaveBeenCalledWith("mine", {
      automationId: "a1",
      runId: null,
    });
    expect(recordAutomationSession).not.toHaveBeenCalled();
    expect(telemetry).toHaveBeenCalledWith("proposal_started", {
      landed: "existing_session",
      auto_started: true,
    });
  });

  it("starts an agent in the session on the branch when none is running", async () => {
    resolveProposalLanding.mockResolvedValue({
      kind: "existing_session",
      session: { id: "mine", repo_root: "/src/app", branch: "fix-ci" },
    });
    startAgent.mockResolvedValue({ agent_id: "ag2", session_id: "mine" });
    const proposal = propose();

    await acceptProposal(proposal.id);

    expect(startAgent).toHaveBeenCalledWith("mine");
    expect(sendAgentMessage).toHaveBeenCalledWith(
      "ag2",
      expect.stringContaining("Scroll the search pivot row"),
    );
    expect(
      emitHostEvent.mock.calls.some(([channel]) => channel === "agent:started"),
    ).toBe(true);
    expect(adoptAutomationSession).not.toHaveBeenCalled();
    expect(requireProposal(proposal.id)).toMatchObject({
      status: "accepted",
      session_id: "mine",
      agent_id: "ag2",
    });
  });
});
