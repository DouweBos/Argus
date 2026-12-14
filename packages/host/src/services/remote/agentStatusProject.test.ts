import type { AgentSession } from "../agent/models";
import type { Session } from "../session/models";
import { afterEach, describe, expect, it } from "vitest";
import { appState } from "../../state";
import { toRemoteAgentStatus } from "./capabilities";

function agentIn(session: Partial<Session>): AgentSession {
  appState.sessions.set("s1", { id: "s1", ...session } as Session);

  return {
    agentId: "a1",
    sessionId: "s1",
    status: "idle",
    runner: { id: "claude-code" },
  } as unknown as AgentSession;
}

describe("toRemoteAgentStatus", () => {
  afterEach(() => appState.sessions.clear());

  it("names an agent's project after its repo", () => {
    const status = toRemoteAgentStatus(
      agentIn({
        kind: "worktree",
        repo_root: "/work/storefront",
        branch: "fix",
      }),
    );

    expect(status.project_name).toBe("storefront");
  });

  it("gives the assistant no project, only its own label", () => {
    const status = toRemoteAgentStatus(
      agentIn({
        kind: "assistant",
        repo_root: "/home/.argus/assistant/chats/db56773f-738f",
        display_name: "Argus Assistant",
      }),
    );

    expect(status.project_name).toBeUndefined();
    expect(status.session_label).toBe("Argus Assistant");
  });

  it("names a teammate's conversation after the teammate, not its folder", () => {
    const status = toRemoteAgentStatus(
      agentIn({
        kind: "automation_host",
        repo_root: "/home/.argus/teammates/t1/threads/3c583d41-abe6",
        display_name: "PR Reviewer",
      }),
    );

    expect(status.project_name).toBeUndefined();
    expect(status.session_label).toBe("PR Reviewer");
  });
});

describe("toRemoteAgentStatus runner_session_id", () => {
  afterEach(() => appState.sessions.clear());

  it("keeps the runner's session once the agent stopped", () => {
    const agent = agentIn({ kind: "worktree", repo_root: "/work/storefront" });
    agent.status = "error";
    agent.resumeRef = "runner-session-1";

    expect(toRemoteAgentStatus(agent).runner_session_id).toBe(
      "runner-session-1",
    );
  });

  it("has none before the runner named one", () => {
    const agent = agentIn({ kind: "worktree", repo_root: "/work/storefront" });
    agent.status = "error";
    agent.resumeRef = null;

    expect(toRemoteAgentStatus(agent).runner_session_id).toBeUndefined();
  });
});
