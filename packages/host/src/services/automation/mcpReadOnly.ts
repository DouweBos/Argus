/**
 * Whether a third-party MCP tool only reads, for the `propose` gate. One rule
 * for claude.ai connectors, plugin servers and the user's own: the server's
 * annotations when it gives them, else a curated list for known connectors,
 * else the tool's verb. Anything unrecognised is refused.
 */

import type { McpToolHints } from "../agent/mcpToolName";
import { splitMcpToolName } from "../agent/mcpToolName";

/**
 * Read tools of connectors known not to annotate, by service. Without
 * hints, anything else on that service (sending, scheduling, canvases) is out.
 */
const CURATED_READS: Record<string, ReadonlySet<string>> = {
  slack: new Set([
    "read_canvas",
    "read_channel",
    "read_file",
    "read_thread",
    "read_user_profile",
    "search_channels",
    "search_public",
    "search_public_and_private",
    "search_users",
  ]),
};

const READING_VERB =
  /^(get|list|read|search|find|fetch|view|describe|show|query|status|count|diff|check)(_|$)/;

/** The service a server key names: `claude_ai_Slack`, `plugin_plex-tools_slack`, `slack` → `slack`. */
function serviceOf(serverKey: string): string {
  return serverKey.split("_").pop()!.toLowerCase();
}

/** `slack_read_thread` on a Slack server → `read_thread`. */
function withoutServicePrefix(tool: string, service: string): string {
  return tool.toLowerCase().startsWith(`${service}_`)
    ? tool.slice(service.length + 1)
    : tool;
}

/** On a curated connector these never pass, whatever the server's hints say. */
const WRITING_VERB =
  /(^|_)(send|schedule|create|update|delete|post|edit|add|remove|invite|react|upload|set)(_|$)/;

export function mcpToolReads(
  toolName: string,
  hints: McpToolHints | undefined,
): boolean {
  const parts = splitMcpToolName(toolName);
  if (!parts || hints?.destructive === true) {
    return false;
  }
  const service = serviceOf(parts.server);
  const tool = withoutServicePrefix(parts.tool, service);
  const curated = CURATED_READS[service];
  if (curated && !curated.has(tool) && WRITING_VERB.test(tool)) {
    return false;
  }
  if (hints?.readOnly != null) {
    return hints.readOnly;
  }
  if (curated) {
    return curated.has(tool);
  }

  return READING_VERB.test(tool);
}
