/** The front desk only routes: it gets the hand-off and none of the tools that change a teammate. */

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { describe, expect, it, vi } from "vitest";

vi.mock("./automationCaller", async (original) => ({
  ...(await original<object>()),
  isAutomationHostAgent: () => true,
  teammateThreadForAgent: (agentId: string | null) => ({
    teammateId: agentId === "desk-agent" ? "desk" : "watcher",
    threadId: `th-${agentId}`,
  }),
}));
vi.mock("../teammate/frontDeskId", async (original) => ({
  ...(await original<object>()),
  isFrontDeskId: (id: string) => id === "desk",
}));
const routeFollowRequest = vi.fn(async () => ({
  kind: "handed_off" as const,
  handle: "watcher",
}));
vi.mock("../slack/service", () => ({ routeFollowRequest }));

const { registerAutomationTools } = await import("./automationTools");

async function toolsFor(agentId: string) {
  const server = new McpServer({ name: "test", version: "1.0.0" });
  registerAutomationTools(server, agentId);
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "caller", version: "1.0.0" });
  await client.connect(clientTransport);
  const names = (await client.listTools()).tools.map((t) => t.name);

  return { client, names };
}

const SELF_TOOLS = [
  "follow",
  "unfollow",
  "list_following",
  "add_own_duty",
  "update_own_duty",
  "rewrite_soul",
  "apply_pending_change",
];

describe("front desk tools", () => {
  it("gives the front desk the routing tool and never a tool that follows or changes anything", async () => {
    const desk = await toolsFor("desk-agent");
    expect(desk.names).toContain("route_follow_request");
    for (const name of SELF_TOOLS) {
      expect(desk.names).not.toContain(name);
    }

    const result = await desk.client.callTool({
      name: "route_follow_request",
      arguments: {},
    });
    expect(routeFollowRequest).toHaveBeenCalledWith("th-desk-agent", {
      handle: null,
      deskAgentId: "desk-agent",
    });
    expect(JSON.stringify(result.content)).toContain("Sent to @watcher");
    await desk.client.close();

    const watcher = await toolsFor("watcher-agent");
    expect(watcher.names).toContain("follow");
    expect(watcher.names).not.toContain("route_follow_request");
    await watcher.client.close();
  });
});
