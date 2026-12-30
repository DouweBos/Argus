import { describe, expect, it } from "vitest";
import type { RemoteMessage } from "../../lib/protocol";
import { mcpLabel } from "./toolCallData";

const injected = (
  tool: string,
  parent_label?: string | null,
): RemoteMessage => ({
  id: "m1",
  role: "system",
  text_blocks: ["hi"],
  tool_calls: [],
  source: { kind: "mcp", tool, parent_label },
});

describe("mcpLabel", () => {
  it("labels a parent callback", () => {
    expect(mcpLabel(injected("parent_callback", "Argus"))?.label).toBe(
      "Argus · Child agents",
    );
  });

  it("names the agent that sent a message", () => {
    expect(mcpLabel(injected("send_agent_message", "Fix login"))?.label).toBe(
      "Fix login → send_agent_message",
    );
    expect(mcpLabel(injected("spawn_agent"))?.label).toBe("MCP · spawn_agent");
  });
});
