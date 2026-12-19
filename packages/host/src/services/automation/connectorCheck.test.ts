import type { Automation, SignalFollow } from "./models";
import { describe, expect, it } from "vitest";
import { connectorSection, neededConnectors } from "./connectorCheck";

function automation(
  playbook: string,
  follows: Partial<SignalFollow>[] = [],
): Automation {
  return {
    playbook,
    extra_instructions: "",
    trigger: { kind: "signal" },
    follows: follows.map((f) => ({
      ended_at: null,
      feature_terms: [],
      ...f,
    })),
  } as unknown as Automation;
}

describe("connector check", () => {
  it("needs Slack and Linear for what the trigger follows, and what the playbook names", () => {
    expect(
      neededConnectors(
        automation("Watch feedback and cross-check Figma.", [
          { kind: "slack_thread" },
          { kind: "linear_project" },
        ]),
      ),
    ).toEqual(["figma", "linear", "slack"]);
    expect(neededConnectors(automation("Summarise the day."))).toEqual([]);
  });

  it("names each needed connector that isn't connected, and says nothing when all are", () => {
    const needed = ["linear", "slack"];
    const lines = connectorSection(needed, [
      { name: "claude.ai Slack", status: "needs-auth" },
    ] as never).join("\n");

    expect(lines).toContain("`claude.ai Slack` is needs-auth");
    expect(lines).toContain("Linear: no MCP server or claude.ai connector");
    expect(
      connectorSection(["slack"], [
        { name: "claude.ai Slack", status: "connected" },
      ] as never),
    ).toEqual([]);
    expect(connectorSection(needed, null)).toEqual([]);
  });
});
