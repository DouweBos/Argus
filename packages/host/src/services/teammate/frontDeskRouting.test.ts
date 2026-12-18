/** The front desk in the app routes a message that opens with `@handle`, like Slack. */

import type { Teammate } from "./models";
import type { AgentSession } from "../agent/models";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appState } from "../../state";
import { frontDeskTarget, routeFrontDeskMessage } from "./frontDeskRouting";
import { forgetThreadSession, registerThreadSession } from "./threadSessions";

const hoisted = vi.hoisted(() => ({
  emit: vi.fn(),
  record: vi.fn(),
  submit: vi.fn(async () => ({ queued: false })),
  capture: vi.fn(),
  settings: { enabled: true },
}));
const TEAMMATES = [
  { id: "t-desk", handle: "front-desk", name: "Argus" },
  { id: "t-ci", handle: "ci-fixer", name: "CI Fixer" },
] as Teammate[];
vi.mock("./registry", () => ({ teammateCache: () => TEAMMATES }));
vi.mock("./frontDeskId", () => ({
  isFrontDeskId: (id: string) => id === "t-desk",
}));
vi.mock("../appSettings/store", () => ({
  loadAppSettings: () => ({ teammates_enabled: hoisted.settings.enabled }),
}));
vi.mock("./threads", () => ({
  openThread: async (id: string) => ({ agent_id: `agent-of-${id}` }),
}));
vi.mock("@argus/host/bus", () => ({ emitHostEvent: hoisted.emit }));
vi.mock("../agent/conversation/folded", () => ({
  recordUserMessage: hoisted.record,
}));
vi.mock("../agent/conversation/actions", () => ({
  submitAgentMessage: hoisted.submit,
}));
vi.mock("../telemetry/telemetry", () => ({ capture: hoisted.capture }));

function agentFor(agentId: string, teammateId: string): void {
  registerThreadSession(`s-${agentId}`, teammateId, `th-${agentId}`, "direct");
  appState.agents.set(agentId, {
    agentId,
    sessionId: `s-${agentId}`,
  } as AgentSession);
}

describe("front desk routing", () => {
  beforeEach(() => {
    hoisted.settings.enabled = true;
    agentFor("desk", "t-desk");
    agentFor("ci", "t-ci");
  });
  afterEach(() => {
    for (const id of ["desk", "ci"]) {
      appState.agents.delete(id);
      forgetThreadSession(`s-${id}`);
    }
    vi.clearAllMocks();
  });

  it("routes only a message to the front desk that opens with another teammate's handle", () => {
    expect(frontDeskTarget("desk", "@ci-fixer why is main red?")?.id).toBe(
      "t-ci",
    );
    expect(
      frontDeskTarget("desk", "why is main red? ask @ci-fixer"),
    ).toBeNull();
    expect(frontDeskTarget("desk", "@front-desk hello")).toBeNull();
    expect(frontDeskTarget("desk", "@nobody hello")).toBeNull();
    expect(frontDeskTarget("ci", "@ci-fixer hello")).toBeNull();
  });

  it("leaves everything to the front desk while teammates are off", () => {
    hoisted.settings.enabled = false;

    expect(frontDeskTarget("desk", "@ci-fixer why is main red?")).toBeNull();
  });

  it("hands the message over, notes where it went and opens the teammate on the sending device", async () => {
    const routed = await routeFrontDeskMessage(
      "desk",
      { text: "@ci-fixer why is main red?", fromOwner: true },
      "phone-1",
    );

    expect(routed?.id).toBe("t-ci");
    expect(hoisted.record).toHaveBeenCalledWith(
      "desk",
      "@ci-fixer why is main red?",
      expect.anything(),
    );
    expect(hoisted.emit).toHaveBeenCalledWith("agent:note:desk", {
      text: "Sent to @ci-fixer",
      kind: "info",
      route: "/teammates/t-ci",
    });
    expect(hoisted.submit).toHaveBeenCalledWith(
      "agent-of-t-ci",
      expect.objectContaining({ text: "why is main red?", fromOwner: true }),
      { documents: "worktree" },
    );
    expect(hoisted.emit).toHaveBeenCalledWith("assistant:navigate", {
      route: "/teammates/t-ci",
      client: null,
      device_id: "phone-1",
    });
    expect(hoisted.capture).toHaveBeenCalledWith("teammate_mentioned", {
      surface: "front_desk",
      resolved: true,
    });
  });

  it("does nothing for a message the front desk should answer", async () => {
    await expect(
      routeFrontDeskMessage("desk", { text: "hello" }, "phone-1"),
    ).resolves.toBeNull();
    expect(hoisted.submit).not.toHaveBeenCalled();
    expect(hoisted.emit).not.toHaveBeenCalled();
  });
});
