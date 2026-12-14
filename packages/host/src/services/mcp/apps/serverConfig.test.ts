import { describe, expect, it } from "vitest";
import { appServer, expandEnv, matchMcpTool } from "./serverConfig";

describe("matchMcpTool", () => {
  const servers = { excalidraw: {}, "my.draw": {}, a: {}, a__b: {}, argus: {} };

  it("splits a runner's tool name into server and tool", () => {
    expect(matchMcpTool("mcp__excalidraw__create_view", servers)).toEqual({
      server: "excalidraw",
      tool: "create_view",
    });
  });

  it("matches Claude Code's spelling of a server name", () => {
    expect(matchMcpTool("mcp__my_draw__draw", servers)?.server).toBe("my.draw");
  });

  it("prefers the longest server name", () => {
    expect(matchMcpTool("mcp__a__b__tool", servers)).toEqual({
      server: "a__b",
      tool: "tool",
    });
  });

  it("skips Argus's own server and non-MCP tools", () => {
    expect(matchMcpTool("mcp__argus__list_sessions", servers)).toBeNull();
    expect(matchMcpTool("Read", servers)).toBeNull();
  });
});

describe("appServer", () => {
  it("expands env in a stdio config", () => {
    expect(
      appServer(
        {
          command: "${MCP_BIN}",
          args: ["--x", "${NOPE:-def}"],
          env: { K: "v" },
        },
        "/wt",
      ),
    ).toMatchObject({
      transport: "stdio",
      command: process.env.MCP_BIN ?? "",
      args: ["--x", "def"],
      env: { K: "v" },
      cwd: "/wt",
    });
  });

  it("reads an HTTP config and leaves SSE out", () => {
    expect(
      appServer({ url: "https://h/mcp", headers: { A: "b" } }, undefined),
    ).toEqual({ transport: "http", url: "https://h/mcp", headers: { A: "b" } });
    expect(
      appServer({ type: "sse", url: "https://h/sse" }, undefined),
    ).toBeNull();
  });
});

describe("expandEnv", () => {
  it("leaves plain text alone", () => {
    expect(expandEnv("a $b ${C}", { C: "c" })).toBe("a $b c");
  });
});
