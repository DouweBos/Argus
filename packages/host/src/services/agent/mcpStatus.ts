import type { McpToolHints } from "./mcpToolName";
import type { AgentSession } from "./models";
import type { RemoteMcpServerStatus } from "@argus/remote-protocol";
import { mcpToolName } from "./mcpToolName";

/** A wedged CLI never answers; the popover would spin forever. */
const MCP_STATUS_TIMEOUT_MS = 5_000;

/**
 * Every MCP server the agent's CLI loaded and whether it connected; null when
 * the runner can't say. A paused agent answers what it last knew.
 */
export async function agentMcpStatus(
  agent: AgentSession,
): Promise<RemoteMcpServerStatus[] | null> {
  return agent.paused ? (agent.mcpServers ?? null) : refreshMcpStatus(agent);
}

/** Ask the live child, and keep the answer for while it's paused. */
export async function refreshMcpStatus(
  agent: AgentSession,
  timeoutMs = MCP_STATUS_TIMEOUT_MS,
): Promise<RemoteMcpServerStatus[] | null> {
  const query = agent.handle.mcpStatus?.bind(agent.handle);
  if (!query) {
    return null;
  }
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("MCP status timed out")),
      timeoutMs,
    );
  });
  try {
    const servers = await Promise.race([query(), timeout]);

    agent.mcpServers = servers.map((s) => ({
      name: s.name,
      status: s.status,
      source: s.source,
      tool_count: s.toolCount,
      error: s.error,
    }));
    agent.mcpToolHints = new Map(
      servers.flatMap((s) =>
        (s.tools ?? []).map((t) => [
          mcpToolName(s.name, t.name),
          { readOnly: t.readOnly, destructive: t.destructive },
        ]),
      ),
    );

    return agent.mcpServers;
  } finally {
    clearTimeout(timer);
  }
}

/** Hints older than this are asked again, so a connector that came up late is seen. */
const HINTS_STALE_MS = 60_000;
const hintsAskedAt = new WeakMap<AgentSession, number>();

/** One tool's annotations, asking the CLI when they're unknown or stale; undefined when it can't say. */
export async function mcpToolHintsFor(
  agent: AgentSession,
  toolName: string,
): Promise<McpToolHints | undefined> {
  const known = agent.mcpToolHints?.get(toolName);
  const askedAt = hintsAskedAt.get(agent) ?? 0;
  if (known || agent.paused || Date.now() - askedAt < HINTS_STALE_MS) {
    return known;
  }
  hintsAskedAt.set(agent, Date.now());
  try {
    await refreshMcpStatus(agent);
  } catch {
    return undefined;
  }

  return agent.mcpToolHints?.get(toolName);
}
