import type { AgentSession } from "./models";
import { beforeEach, describe, expect, it, vi } from "vitest";

const respawnAgent = vi.fn(async () => {});
vi.mock("./lifecycle", () => ({ respawnAgent }));
const capture = vi.fn();
vi.mock("../telemetry/telemetry", () => ({ capture }));
const disk = vi.hoisted(() => ({ low: false }));
vi.mock("./stopReason", () => ({ isDiskLow: async () => disk.low }));
vi.mock("@argus/conversation/live", () => ({ liveConversation: () => null }));

const { appState } = await import("../../state");
const { resumeStoppedAgent } = await import("./resumeInPlace");

function addAgent(over: Partial<AgentSession> = {}): void {
  appState.agents.set("a1", {
    agentId: "a1",
    sessionId: "s1",
    status: "error",
    resumeRef: "claude-1",
    stopReason: "disk_full",
    ...over,
  } as AgentSession);
}

describe("resumeStoppedAgent", () => {
  beforeEach(() => {
    appState.agents.clear();
    appState.sessions.clear();
    appState.sessions.set("s1", { id: "s1", path: "/tmp" } as never);
    respawnAgent.mockClear();
    capture.mockClear();
    disk.low = false;
  });

  it("respawns the same agent on its conversation", async () => {
    addAgent();
    await resumeStoppedAgent("a1", "send");
    expect(respawnAgent).toHaveBeenCalledWith("a1", {
      keepModel: true,
      resumeRef: "claude-1",
    });
    expect(capture).toHaveBeenCalledWith("agent_resumed_inline", {
      via: "send",
      stop_reason: "disk_full",
    });
  });

  it("waits for space while the disk is still full", async () => {
    addAgent();
    disk.low = true;
    await expect(resumeStoppedAgent("a1", "button")).rejects.toMatch(
      /disk is still full/,
    );
    expect(respawnAgent).not.toHaveBeenCalled();
  });

  it("refuses a running agent or one with nothing to resume", async () => {
    addAgent({ status: "idle" });
    await expect(resumeStoppedAgent("a1", "button")).rejects.toMatch(
      /already running/,
    );
    addAgent({ resumeRef: null });
    await expect(resumeStoppedAgent("a1", "button")).rejects.toMatch(
      /no conversation/,
    );
  });
});
