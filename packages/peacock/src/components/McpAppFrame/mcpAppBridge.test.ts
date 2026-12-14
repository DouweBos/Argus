import { describe, expect, it } from "vitest";
import {
  MCP_APP_REFUSAL,
  McpAppBridge,
  type McpAppCall,
  type McpAppOutput,
  mcpAppCsp,
  mcpAppDocument,
} from "./mcpAppBridge";

const context = { dark: true, platform: "web", hostVersion: "1.0" };
const running: McpAppCall = { input: { shape: "circle" } };
const done: McpAppCall = {
  input: { shape: "circle" },
  result: ['{"nodes":3}'],
};

const sent = (out: McpAppOutput) =>
  out.kind === "send" ? (out.message as Record<string, any>) : {};

describe("mcpAppBridge", () => {
  it("answers ui/initialize with the host's theme and the view's protocol version", () => {
    const out = new McpAppBridge().receive(
      {
        jsonrpc: "2.0",
        id: 1,
        method: "ui/initialize",
        params: { protocolVersion: "2026-01-26" },
      },
      running,
      context,
    );
    expect(sent(out[0]).id).toBe(1);
    expect(sent(out[0]).result.protocolVersion).toBe("2026-01-26");
    expect(sent(out[0]).result.hostContext).toMatchObject({
      theme: "dark",
      displayMode: "inline",
      platform: "web",
    });
  });

  it("answers ping", () => {
    const out = new McpAppBridge().receive(
      { jsonrpc: "2.0", id: 2, method: "ping" },
      running,
      context,
    );
    expect(sent(out[0])).toEqual({ jsonrpc: "2.0", id: 2, result: {} });
  });

  it("refuses tool calls and every other request from the view", () => {
    const out = new McpAppBridge().receive(
      {
        jsonrpc: "2.0",
        id: "x",
        method: "tools/call",
        params: { name: "draw" },
      },
      done,
      context,
    );
    expect(sent(out[0]).id).toBe("x");
    expect(sent(out[0]).error).toEqual({
      code: -32601,
      message: MCP_APP_REFUSAL,
    });
  });

  it("sends the input once initialized, and the result once the call has one, each once", () => {
    const bridge = new McpAppBridge();
    expect(bridge.update(running)).toEqual([]);
    const first = bridge.receive(
      { jsonrpc: "2.0", method: "ui/notifications/initialized" },
      running,
      context,
    );
    expect(first).toHaveLength(1);
    expect(sent(first[0]).method).toBe("ui/notifications/tool-input");
    expect(sent(first[0]).params.arguments.shape).toBe("circle");

    const second = bridge.update(done);
    expect(second).toHaveLength(1);
    expect(sent(second[0]).method).toBe("ui/notifications/tool-result");
    expect(sent(second[0]).params.structuredContent.nodes).toBe(3);
    expect(bridge.update(done)).toEqual([]);
  });

  it("marks a failed call's result as an error, without structured content for plain text", () => {
    const bridge = new McpAppBridge();
    bridge.receive(
      { jsonrpc: "2.0", method: "ui/notifications/initialized" },
      running,
      context,
    );
    const out = bridge.update({ input: {}, result: ["boom"], isError: true });
    expect(sent(out[0]).params).toEqual({
      content: [{ type: "text", text: "boom" }],
      isError: true,
    });
  });

  it("resizes to the height the view reports", () => {
    const out = new McpAppBridge().receive(
      {
        jsonrpc: "2.0",
        method: "ui/notifications/size-changed",
        params: { width: 300, height: 412 },
      },
      done,
      context,
    );
    expect(out).toEqual([{ kind: "resize", height: 412 }]);
  });

  it("ignores anything that isn't a JSON-RPC message", () => {
    expect(new McpAppBridge().receive("hello", done, context)).toEqual([]);
  });
});

describe("mcpAppDocument", () => {
  it("puts the policy first in the head, not in a header element", () => {
    const doc = mcpAppDocument(
      "<!doctype html><html><header></header><head><title>x</title></head></html>",
      [],
      [],
    );
    expect(doc).toContain('<head><meta http-equiv="Content-Security-Policy"');
    expect(doc).toContain('name="viewport"');
  });

  it("keeps the view's own viewport", () => {
    const doc = mcpAppDocument(
      '<head><meta name=viewport content="width=400"></head>',
      [],
      [],
    );
    expect(doc).not.toContain("width=device-width");
  });

  it("allows only declared origins and drops anything that could add a directive", () => {
    const csp = mcpAppCsp(
      ["https://api.example.com", "https://x; script-src *"],
      ["https://*.cdn.example.com:8443", "'unsafe-hashes'"],
    );
    expect(csp).toContain("connect-src https://api.example.com;");
    expect(csp).toContain("https://*.cdn.example.com:8443");
    expect(csp).not.toContain("script-src *");
    expect(csp).not.toContain("unsafe-hashes");
    expect(mcpAppCsp([], [])).toContain("connect-src 'none'");
  });
});
