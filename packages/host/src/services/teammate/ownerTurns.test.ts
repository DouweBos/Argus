import type { AgentSession } from "../agent/models";
import { afterEach, describe, expect, it, vi } from "vitest";
import { appState } from "../../state";
import { noteTurnAuthor } from "./ownerTurns";
import {
  forgetThreadSession,
  isOwnerTurn,
  registerThreadSession,
} from "./threadSessions";

const setAgentPermissionMode = vi.fn(async () => undefined);
vi.mock("../agent/agentService", () => ({ setAgentPermissionMode }));
vi.mock("../appSettings/store", () => ({
  loadAppSettings: () => ({ default_permission_mode: "auto" }),
}));
vi.mock("../telemetry/telemetry", () => ({ capture: vi.fn() }));
vi.mock("@argus/host/logger", () => ({ warn: vi.fn(), info: vi.fn() }));

function teammateAgent(permissionMode: string): void {
  registerThreadSession("thread-s", "t1", "th1", "slack");
  appState.agents.set("a1", {
    agentId: "a1",
    sessionId: "thread-s",
    permissionMode,
  } as unknown as AgentSession);
}

describe("owner turns", () => {
  afterEach(() => {
    appState.agents.delete("a1");
    forgetThreadSession("thread-s");
    setAgentPermissionMode.mockClear();
  });

  it("runs its owner's turns in the owner's default mode, and puts plan back for anyone else", async () => {
    teammateAgent("plan");

    await expect(noteTurnAuthor("a1", true)).resolves.toBe(true);
    expect(isOwnerTurn("thread-s")).toBe(true);
    expect(setAgentPermissionMode).toHaveBeenLastCalledWith("a1", "auto");

    // Still the owner: nothing to tell or switch.
    await expect(noteTurnAuthor("a1", true)).resolves.toBe(false);
    expect(setAgentPermissionMode).toHaveBeenCalledTimes(1);

    await expect(noteTurnAuthor("a1", false)).resolves.toBe(false);
    expect(isOwnerTurn("thread-s")).toBe(false);
    expect(setAgentPermissionMode).toHaveBeenLastCalledWith("a1", "plan");
  });

  it("switches nothing when the teammate already runs in the owner's mode", async () => {
    teammateAgent("auto");
    await noteTurnAuthor("a1", true);
    await noteTurnAuthor("a1", false);

    expect(setAgentPermissionMode).not.toHaveBeenCalled();
  });

  it("puts a teammate in another mode back in it", async () => {
    teammateAgent("default");
    await noteTurnAuthor("a1", true);
    await noteTurnAuthor("a1", false);

    expect(setAgentPermissionMode.mock.calls).toEqual([
      ["a1", "auto"],
      ["a1", "default"],
    ]);
  });

  it("ignores agents outside a teammate conversation", async () => {
    appState.agents.set("a1", {
      agentId: "a1",
      sessionId: "plain",
      permissionMode: "plan",
    } as unknown as AgentSession);

    await expect(noteTurnAuthor("a1", true)).resolves.toBe(false);
    expect(isOwnerTurn("plain")).toBe(false);
  });
});
