// @vitest-environment jsdom
import type { Transport } from "@argus/remote-client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toMcpAppCall } from "../ui/transcript/McpAppSlot";
import type { RemoteToolCall } from "../lib/protocol";
import { useConnectionStore } from "./connection";
import { mcpAppKey, useMcpAppsStore } from "./mcpApps";

const app = {
  uri: "ui://charts/bar.html",
  html: "<html></html>",
  connectDomains: [],
  resourceDomains: [],
};

function fakeHost(answer: (tool: string) => unknown) {
  const request = vi.fn(async (_method: string, params: { tool_name: string }) =>
    answer(params.tool_name),
  );
  useConnectionStore.setState({
    transport: { request } as unknown as Transport,
    connection: "ready",
  });

  return request;
}

describe("mcp apps", () => {
  beforeEach(() => useMcpAppsStore.setState({ apps: {} }));

  it("asks the host once per session and tool, caching a tool without an app too", async () => {
    const request = fakeHost((tool) => (tool === "mcp__charts__bar" ? app : null));
    const { load } = useMcpAppsStore.getState();
    const [a, b] = await Promise.all([
      load("s1", "mcp__charts__bar"),
      load("s1", "mcp__charts__bar"),
    ]);
    expect(a).toEqual(app);
    expect(b).toEqual(app);
    expect(await load("s1", "mcp__other__x")).toBeNull();
    await load("s1", "mcp__other__x");
    expect(request).toHaveBeenCalledTimes(2);
    expect(useMcpAppsStore.getState().apps[mcpAppKey("s1", "mcp__other__x")]).toBeNull();
  });

  it("treats a failed read as no app", async () => {
    fakeHost(() => {
      throw new Error("unreachable");
    });
    expect(await useMcpAppsStore.getState().load("s1", "mcp__x__y")).toBeNull();
  });

  it("tells the app the result only once the call has finished", () => {
    const tc = {
      id: "t1",
      name: "mcp__charts__bar",
      input: { title: "x" },
      result_blocks: [{ type: "text", text: '{"a":1}' }],
      status: "running",
    } as RemoteToolCall;
    expect(toMcpAppCall(tc).result).toBeUndefined();
    expect(toMcpAppCall({ ...tc, status: "error" })).toEqual({
      input: { title: "x" },
      result: ['{"a":1}'],
      isError: true,
    });
  });
});
