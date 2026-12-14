import { mkdtempSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  settings: {} as { mcp_apps?: boolean },
  servers: {} as Record<string, Record<string, unknown>>,
}));

vi.mock("../../appSettings/store", () => ({
  loadAppSettings: () => state.settings,
}));
vi.mock("../userConfig", () => ({
  buildMergedMcpServers: () => Promise.resolve(structuredClone(state.servers)),
}));
vi.mock("../../telemetry/telemetry", () => ({ capture: vi.fn() }));

const { mcpAppForTool, resetMcpAppCache, resourceUriOf } =
  await import("./mcpApps");
const { capture } = await import("../../telemetry/telemetry");

/** A stdio MCP Apps server in one `node -e` script; it logs each start to `log`. */
function appServer(log: string) {
  const script = `
    require("node:fs").appendFileSync(${JSON.stringify(log)}, "start\\n");
    const rl = require("node:readline").createInterface({ input: process.stdin });
    const send = (m) => process.stdout.write(JSON.stringify(m) + "\\n");
    rl.on("line", (line) => {
      const m = JSON.parse(line);
      if (m.method === "initialize") send({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: m.params.protocolVersion, capabilities: { tools: {}, resources: {} }, serverInfo: { name: "draw", version: "1" } } });
      if (m.method === "tools/list") send({ jsonrpc: "2.0", id: m.id, result: { tools: [
        { name: "draw", inputSchema: { type: "object" }, _meta: { ui: { resourceUri: "ui://draw/view.html" } } },
        { name: "plain", inputSchema: { type: "object" } },
      ] } });
      if (m.method === "resources/read") send({ jsonrpc: "2.0", id: m.id, result: { contents: [
        { uri: m.params.uri, mimeType: "text/html;profile=mcp-app", text: "<p>diagram</p>",
          _meta: { ui: { csp: { connectDomains: ["https://api.example.com"], resourceDomains: ["https://cdn.example.com", 4] }, prefersBorder: true } } },
      ] } });
    });`;

  return { command: process.execPath, args: ["-e", script] };
}

function starts(log: string): number {
  try {
    return readFileSync(log, "utf8").split("\n").filter(Boolean).length;
  } catch {
    return 0;
  }
}

describe("mcpAppForTool", () => {
  let log: string;

  beforeEach(() => {
    resetMcpAppCache();
    vi.mocked(capture).mockClear();
    delete state.settings.mcp_apps;
    log = path.join(mkdtempSync(path.join(os.tmpdir(), "mcp-apps-")), "log");
    state.servers = { "my draw": appServer(log) };
  });

  it("reads the view a tool names, with its CSP domains", async () => {
    const app = await mcpAppForTool("no-session", "mcp__my_draw__draw");
    expect(app).toEqual({
      uri: "ui://draw/view.html",
      html: "<p>diagram</p>",
      connectDomains: ["https://api.example.com"],
      resourceDomains: ["https://cdn.example.com"],
      prefersBorder: true,
    });
    expect(capture).toHaveBeenCalledWith("mcp_app_loaded", {
      outcome: "shown",
      transport: "stdio",
    });
  });

  it("asks the server once, then answers from the cache", async () => {
    await mcpAppForTool("no-session", "mcp__my_draw__draw");
    await mcpAppForTool("no-session", "mcp__my_draw__draw");
    await expect(
      mcpAppForTool("no-session", "mcp__my_draw__plain"),
    ).resolves.toBeNull();
    expect(starts(log)).toBe(1);
  });

  it("is null for tools without a view, other servers and when turned off", async () => {
    await expect(
      mcpAppForTool("no-session", "mcp__my_draw__plain"),
    ).resolves.toBeNull();
    await expect(
      mcpAppForTool("no-session", "mcp__other__draw"),
    ).resolves.toBeNull();
    await expect(mcpAppForTool("no-session", "Read")).resolves.toBeNull();
    resetMcpAppCache();
    state.settings.mcp_apps = false;
    await expect(
      mcpAppForTool("no-session", "mcp__my_draw__draw"),
    ).resolves.toBeNull();
  });

  it("reports a server that can't start as failed", async () => {
    state.servers = { broken: { command: "/nonexistent/mcp-server" } };
    await expect(
      mcpAppForTool("no-session", "mcp__broken__draw"),
    ).resolves.toBeNull();
    expect(capture).toHaveBeenCalledWith("mcp_app_loaded", {
      outcome: "failed",
      transport: "stdio",
    });
  });
});

describe("resourceUriOf", () => {
  it("takes the spec's and the draft's spelling, only for ui:// URIs", () => {
    expect(resourceUriOf({ ui: { resourceUri: "ui://a" } })).toBe("ui://a");
    expect(resourceUriOf({ "ui/resourceUri": "ui://b" })).toBe("ui://b");
    expect(resourceUriOf({ ui: { resourceUri: "https://x" } })).toBeNull();
    expect(resourceUriOf(undefined)).toBeNull();
  });
});
