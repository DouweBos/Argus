import type { StdioServer } from "./stdioTransport";
import type { McpServers } from "@argus/agent-runner";

/** How Argus reaches a server for its app; `sse` servers are left out. */
export type AppServer =
  | { transport: "http"; url: string; headers: Record<string, string> }
  | (StdioServer & { transport: "stdio" });

/** Argus's own server has no apps. */
const OWN_SERVER = "argus";

/** Claude Code's spelling of a server name inside `mcp__<server>__<tool>`. */
function normalized(name: string): string {
  return name.replace(/[^a-zA-Z0-9_-]/g, "_");
}

/**
 * The configured server and bare tool name a runner's `mcp__<server>__<tool>`
 * call stands for; null for anything else.
 */
export function matchMcpTool(
  toolName: string,
  servers: McpServers,
): { server: string; tool: string } | null {
  if (!toolName.startsWith("mcp__")) {
    return null;
  }
  const rest = toolName.slice("mcp__".length);
  // Longest name first, so `a__b` wins over `a` when both are configured.
  const names = Object.keys(servers)
    .filter((n) => n !== OWN_SERVER)
    .sort((a, b) => b.length - a.length);
  for (const name of names) {
    for (const spelled of new Set([name, normalized(name)])) {
      if (rest.startsWith(`${spelled}__`) && rest.length > spelled.length + 2) {
        return { server: name, tool: rest.slice(spelled.length + 2) };
      }
    }
  }

  return null;
}

/** Expands `${VAR}` and `${VAR:-default}` the way Claude Code does in `.mcp.json`. */
export function expandEnv(
  value: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  return value.replace(
    /\$\{([A-Za-z_][A-Za-z0-9_]*)(?::-([^}]*))?\}/g,
    (_, name: string, fallback?: string) => env[name] ?? fallback ?? "",
  );
}

function stringRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object") {
    return {};
  }

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter((e): e is [string, string] => typeof e[1] === "string")
      .map(([k, v]) => [k, expandEnv(v)]),
  );
}

export function appServer(
  config: Record<string, unknown>,
  cwd: string | undefined,
): AppServer | null {
  const type = typeof config.type === "string" ? config.type : undefined;
  if (typeof config.url === "string") {
    return type === "sse"
      ? null
      : {
          transport: "http",
          url: expandEnv(config.url),
          headers: stringRecord(config.headers),
        };
  }
  if (typeof config.command !== "string") {
    return null;
  }
  const args = Array.isArray(config.args)
    ? config.args.filter((a): a is string => typeof a === "string")
    : [];

  return {
    transport: "stdio",
    command: expandEnv(config.command),
    args: args.map((a) => expandEnv(a)),
    env: stringRecord(config.env),
    cwd,
  };
}
