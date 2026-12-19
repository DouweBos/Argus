/** What an MCP server says about one tool; null when it gave no hint. */
export interface McpToolHints {
  readOnly: boolean | null;
  destructive: boolean | null;
}

/** A server name as the CLI spells it in tool names: `claude.ai Slack` → `claude_ai_Slack`. */
export function mcpServerKey(serverName: string): string {
  const key = serverName.replace(/[^a-zA-Z0-9_-]/g, "_");

  return serverName.startsWith("claude.ai ")
    ? key.replace(/_+/g, "_").replace(/^_|_$/g, "")
    : key;
}

/** The name the CLI asks permission for: `mcp__<server>__<tool>`. */
export function mcpToolName(serverName: string, tool: string): string {
  return tool.startsWith("mcp__")
    ? tool
    : `mcp__${mcpServerKey(serverName)}__${tool}`;
}

/** `mcp__claude_ai_Slack__slack_read_thread` → server key and bare tool; null for non-MCP tools. */
export function splitMcpToolName(
  toolName: string,
): { server: string; tool: string } | null {
  const match = /^mcp__(.+?)__(.+)$/.exec(toolName);

  return match ? { server: match[1]!, tool: match[2]! } : null;
}
