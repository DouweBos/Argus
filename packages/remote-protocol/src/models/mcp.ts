import { z } from "zod";

/** An MCP server Argus inherits from Claude Code's own config. */
export const InheritedMcpServer = z.object({
  /** Server name (the key inside `mcpServers`). */
  name: z.string(),
  /** Server config — opaque object passed straight through to Claude Code. */
  config: z.record(z.string(), z.unknown()),
  /** Where the entry came from (e.g. `"plugin:team-tools"`, `".mcp.json"`). */
  source: z.string(),
});
export type InheritedMcpServer = z.infer<typeof InheritedMcpServer>;

export const McpTool = z.object({
  name: z.string(),
  description: z.string().optional(),
});
export type McpTool = z.infer<typeof McpTool>;

/** Result of a connectivity probe against an MCP server. */
export const McpTestResult = z.object({
  ok: z.boolean(),
  transport: z.enum(["http", "stdio", "unknown"]),
  latencyMs: z.number().optional(),
  protocolVersion: z.string().optional(),
  serverInfo: z
    .object({ name: z.string().optional(), version: z.string().optional() })
    .optional(),
  /** Tools advertised by the server (HTTP transport only, best-effort). */
  tools: z.array(McpTool).optional(),
  error: z.string().optional(),
  /** HTTP status code, when the failure came from the transport layer. */
  status: z.number().optional(),
  /** Raw `WWW-Authenticate` header from a 401/403, if any. */
  wwwAuthenticate: z.string().optional(),
  /** OAuth protected-resource metadata URL parsed from `WWW-Authenticate`. */
  resourceMetadataUrl: z.string().optional(),
  /** Truncated response body for diagnosis (max ~500 chars). */
  bodySnippet: z.string().optional(),
  /** Short, human-friendly next-step suggestion. */
  hint: z.string().optional(),
});
export type McpTestResult = z.infer<typeof McpTestResult>;

/** OAuth status for a single MCP server — never the token itself. */
export const McpOAuthStatus = z.object({
  resource: z.string(),
  hasRefreshToken: z.boolean(),
  /** Epoch ms when the access token stops being valid. */
  expiresAt: z.number().nullable(),
  scope: z.string().nullable(),
});
export type McpOAuthStatus = z.infer<typeof McpOAuthStatus>;

/**
 * The view an MCP Apps tool ships (`_meta.ui.resourceUri`), read from its
 * server so clients can show it under the tool call.
 */
export const McpAppResource = z.object({
  uri: z.string(),
  html: z.string(),
  /** Origins the view may fetch from, from the resource's `_meta.ui.csp`. */
  connectDomains: z.array(z.string()),
  /** Origins the view may load scripts, styles, images and fonts from. */
  resourceDomains: z.array(z.string()),
  prefersBorder: z.boolean().optional(),
});
export type McpAppResource = z.infer<typeof McpAppResource>;
