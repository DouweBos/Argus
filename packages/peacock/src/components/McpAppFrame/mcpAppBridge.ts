/**
 * The host half of the MCP Apps protocol for one display-only view, and the
 * document it runs as. Calls back into tools are refused. Mirrors ArgusUI's
 * `McpAppBridge` and `McpAppPage`.
 */

/** What the view is told about its tool call. */
export interface McpAppCall {
  input: Record<string, unknown>;
  /** The result's text blocks; undefined while the call hasn't finished. */
  result?: string[];
  isError?: boolean;
}

export interface McpAppContext {
  dark: boolean;
  platform: string;
  hostVersion: string;
}

export type McpAppOutput =
  | { kind: "resize"; height: number }
  | { kind: "send"; message: JsonRpcMessage };

export type JsonRpcMessage = Record<string, unknown>;

export const MCP_APP_FALLBACK_PROTOCOL_VERSION = "2026-01-26";
export const MCP_APP_REFUSAL = "Argus shows this app read-only";
export const MCP_APP_INITIAL_HEIGHT = 240;
export const MCP_APP_MIN_HEIGHT = 40;
export const MCP_APP_MAX_HEIGHT = 720;

export function clampMcpAppHeight(height: number): number {
  return Math.min(Math.max(height, MCP_APP_MIN_HEIGHT), MCP_APP_MAX_HEIGHT);
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export class McpAppBridge {
  initialized = false;
  private sentInput = false;
  private sentResult = false;

  /** Answers one message the view posted. */
  receive(
    message: unknown,
    call: McpAppCall,
    context: McpAppContext,
  ): McpAppOutput[] {
    if (!isObject(message) || typeof message.method !== "string") {
      return [];
    }
    const { id, method, params } = message;
    if (id !== undefined && id !== null) {
      return [{ kind: "send", message: response(id, method, params, context) }];
    }
    if (method === "ui/notifications/initialized") {
      this.initialized = true;

      return this.update(call);
    }
    if (method === "ui/notifications/size-changed") {
      const height = isObject(params) ? params.height : undefined;

      return typeof height === "number" ? [{ kind: "resize", height }] : [];
    }

    return [];
  }

  /** What the view hasn't been told yet: the call's input, then its result once it has one. */
  update(call: McpAppCall): McpAppOutput[] {
    if (!this.initialized) {
      return [];
    }
    const out: McpAppOutput[] = [];
    if (!this.sentInput) {
      this.sentInput = true;
      out.push({
        kind: "send",
        message: notification("ui/notifications/tool-input", {
          arguments: call.input,
        }),
      });
    }
    if (!this.sentResult && call.result !== undefined) {
      this.sentResult = true;
      out.push({
        kind: "send",
        message: notification(
          "ui/notifications/tool-result",
          mcpAppToolResult(call),
        ),
      });
    }

    return out;
  }
}

function response(
  id: unknown,
  method: string,
  params: unknown,
  context: McpAppContext,
): JsonRpcMessage {
  if (method === "ui/initialize") {
    const asked = isObject(params) ? params.protocolVersion : undefined;

    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion:
          typeof asked === "string" ? asked : MCP_APP_FALLBACK_PROTOCOL_VERSION,
        hostInfo: { name: "Argus", version: context.hostVersion },
        hostCapabilities: {},
        hostContext: {
          theme: context.dark ? "dark" : "light",
          displayMode: "inline",
          availableDisplayModes: ["inline"],
          platform: context.platform,
        },
      },
    };
  }
  if (method === "ping") {
    return { jsonrpc: "2.0", id, result: {} };
  }

  return {
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: MCP_APP_REFUSAL },
  };
}

function notification(method: string, params: JsonRpcMessage): JsonRpcMessage {
  return { jsonrpc: "2.0", method, params };
}

/** The call's result as a `CallToolResult`; a lone JSON object also goes in as `structuredContent`. */
export function mcpAppToolResult(call: McpAppCall): JsonRpcMessage {
  const texts = call.result ?? [];
  const result: JsonRpcMessage = {
    content: texts.map((text) => ({ type: "text", text })),
  };
  if (texts.length === 1) {
    try {
      const parsed: unknown = JSON.parse(texts[0]);
      if (isObject(parsed)) {
        result.structuredContent = parsed;
      }
    } catch {
      // Plain text: content alone.
    }
  }
  if (call.isError) {
    result.isError = true;
  }

  return result;
}

// The document

const ORIGIN = /^(https?|wss?):\/\/(\*\.)?[A-Za-z0-9.-]+(:\d{1,5})?$/;

/** Plain origins only (`https://*.example.com:8443`); anything that could add a directive is dropped. */
export function mcpAppOrigins(domains: string[]): string[] {
  return domains.filter((d) => ORIGIN.test(d));
}

export function mcpAppCsp(connect: string[], resources: string[]): string {
  const res = mcpAppOrigins(resources);
  const conn = mcpAppOrigins(connect);
  const list = (base: string, extra: string[]) => [base, ...extra].join(" ");

  return [
    "default-src 'none'",
    list("script-src 'unsafe-inline' 'unsafe-eval' blob: data:", res),
    list("style-src 'unsafe-inline' data:", res),
    list("img-src data: blob:", res),
    list("font-src data:", res),
    list("media-src data: blob:", res),
    conn.length === 0 ? "connect-src 'none'" : list("connect-src", conn),
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
}

/** The view's HTML with its Content Security Policy put first in its head. */
export function mcpAppDocument(
  html: string,
  connectDomains: string[],
  resourceDomains: string[],
): string {
  let meta = `<meta http-equiv="Content-Security-Policy" content="${mcpAppCsp(connectDomains, resourceDomains)}">`;
  // Without one, a phone lays the view out at desktop width and shrinks it.
  if (!/<meta[^>]+name=["']?viewport/i.test(html)) {
    meta += `<meta name="viewport" content="width=device-width, initial-scale=1">`;
  }
  for (const tag of [/<head(\s[^>]*)?>/i, /<html(\s[^>]*)?>/i]) {
    const open = tag.exec(html);
    if (open) {
      const end = open.index + open[0].length;

      return html.slice(0, end) + meta + html.slice(end);
    }
  }

  return meta + html;
}
