import type {
  RunnerMcpControl,
  RunnerMcpControlResult,
  RunnerMcpServerStatus,
  RunnerMcpTool,
} from "../types";
import type { McpControlPayload } from "./protocol";

/** The CLI's `mcp_status` response, minus configs (they can hold secrets). */
export function parseMcpStatus(
  response: Record<string, unknown> | undefined,
): RunnerMcpServerStatus[] {
  const servers = response?.mcpServers;
  if (!Array.isArray(servers)) {
    return [];
  }

  return servers.flatMap((raw: unknown) => {
    if (!raw || typeof raw !== "object") {
      return [];
    }
    const s = raw as Record<string, unknown>;
    if (typeof s.name !== "string") {
      return [];
    }

    return [
      {
        name: s.name,
        status: typeof s.status === "string" ? s.status : "unknown",
        source: typeof s.source === "string" ? s.source : null,
        toolCount: Array.isArray(s.tools) ? s.tools.length : null,
        error: typeof s.error === "string" ? s.error : null,
        ...(Array.isArray(s.tools) ? { tools: parseTools(s.tools) } : {}),
      },
    ];
  });
}

function hint(
  annotations: Record<string, unknown>,
  ...keys: string[]
): boolean | null {
  for (const key of keys) {
    if (typeof annotations[key] === "boolean") {
      return annotations[key];
    }
  }

  return null;
}

/** The CLI reports `readOnly`/`destructive`; the MCP spec spells them `…Hint`. */
function parseTools(raw: unknown[]): RunnerMcpTool[] {
  return raw.flatMap((t: unknown) => {
    if (!t || typeof t !== "object") {
      return [];
    }
    const tool = t as Record<string, unknown>;
    if (typeof tool.name !== "string") {
      return [];
    }
    const annotations =
      tool.annotations && typeof tool.annotations === "object"
        ? (tool.annotations as Record<string, unknown>)
        : {};

    return [
      {
        name: tool.name,
        readOnly: hint(annotations, "readOnly", "readOnlyHint"),
        destructive: hint(annotations, "destructive", "destructiveHint"),
      },
    ];
  });
}

export function mcpControlPayload(
  request: RunnerMcpControl,
): McpControlPayload {
  const serverName = request.server;
  switch (request.action) {
    case "reconnect":
      return { subtype: "mcp_reconnect", serverName };
    case "enable":
    case "disable":
      return {
        subtype: "mcp_toggle",
        serverName,
        enabled: request.action === "enable",
      };
    case "sign_in":
      return { subtype: "mcp_authenticate", serverName };
    case "finish_sign_in":
      return {
        subtype: "mcp_oauth_callback_url",
        serverName,
        callbackUrl: request.callbackUrl,
      };
  }
}

/** `mcp_authenticate` answers with the page to sign in on; the rest answer nothing. */
export function parseMcpControlResult(
  response: Record<string, unknown> | undefined,
): RunnerMcpControlResult {
  const authUrl = response?.authUrl;

  return {
    authUrl: typeof authUrl === "string" && authUrl ? authUrl : null,
    callbackExpected: response?.callbackExpected === true,
  };
}
