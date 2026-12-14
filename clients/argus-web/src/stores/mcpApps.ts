/**
 * The app each MCP tool ships, per session and tool, so a tool called many
 * times in a chat is asked for once. A tool with no app is cached too.
 */

import { create } from "zustand";
import type { ResultOf } from "../lib/protocol";
import { request } from "../lib/request";
import { readyTransport } from "./connection";

export type McpApp = ResultOf<"mcp.app_for_tool">;

interface McpAppsState {
  /** Keyed by `mcpAppKey`; null when the tool has no app or it couldn't be read. */
  apps: Record<string, McpApp>;
  load: (sessionId: string, toolName: string) => Promise<McpApp>;
}

export const mcpAppKey = (sessionId: string, toolName: string) =>
  `${sessionId}\u0000${toolName}`;

const inFlight = new Map<string, Promise<McpApp>>();

export const useMcpAppsStore = create<McpAppsState>()((set, get) => ({
  apps: {},

  load: (sessionId, toolName) => {
    const key = mcpAppKey(sessionId, toolName);
    if (key in get().apps) {
      return Promise.resolve(get().apps[key]);
    }
    const transport = readyTransport();
    if (!transport) {
      return Promise.resolve(null);
    }
    const pending =
      inFlight.get(key) ??
      request(
        transport,
        "mcp.app_for_tool",
        { session_id: sessionId, tool_name: toolName },
        { background: true },
      )
        .catch((): McpApp => null)
        .then((app) => {
          inFlight.delete(key);
          set((s) => ({ apps: { ...s.apps, [key]: app } }));

          return app;
        });
    inFlight.set(key, pending);

    return pending;
  },
}));
