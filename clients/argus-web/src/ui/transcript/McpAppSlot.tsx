/** The app an MCP tool ships, under its call: display-only, once the call isn't waiting for permission. */

import { useEffect, useMemo } from "react";
import { McpAppFrame, type McpAppCall } from "@argus/peacock";
import type { RemoteToolCall } from "../../lib/protocol";
import { getResolvedTheme } from "../../lib/theme";
import { sessionOfAgent } from "../../routing/open";
import { useAgentsStore } from "../../stores/agents";
import { mcpAppKey, useMcpAppsStore } from "../../stores/mcpApps";

const HOST_VERSION =
  typeof __ARGUS_VERSION__ === "string" ? __ARGUS_VERSION__ : "0";

export function toMcpAppCall(tc: RemoteToolCall): McpAppCall {
  const finished = tc.status === "done" || tc.status === "error";

  return {
    input: tc.input,
    result: finished
      ? tc.result_blocks.flatMap((b) => (b.type === "text" ? [b.text] : []))
      : undefined,
    isError: tc.is_error === true || tc.status === "error",
  };
}

export function McpAppSlot({
  agentId,
  tc,
  pending,
}: {
  agentId: string;
  tc: RemoteToolCall;
  pending: boolean;
}) {
  const sessionId =
    useAgentsStore((s) => s.statusByAgent[agentId]?.session_id) ??
    sessionOfAgent(agentId);
  const wanted = tc.name.startsWith("mcp__") && !pending && !!sessionId;
  const key = sessionId ? mcpAppKey(sessionId, tc.name) : "";
  const app = useMcpAppsStore((s) => s.apps[key] ?? null);
  const load = useMcpAppsStore((s) => s.load);
  const call = useMemo(() => toMcpAppCall(tc), [tc]);

  useEffect(() => {
    if (wanted && sessionId) {
      load(sessionId, tc.name).catch(() => {});
    }
  }, [wanted, sessionId, tc.name, load]);

  if (!wanted || !app) {
    return null;
  }

  return (
    <McpAppFrame
      resource={app}
      call={call}
      dark={getResolvedTheme() === "dark"}
      hostVersion={HOST_VERSION}
    />
  );
}
