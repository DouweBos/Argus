/**
 * MCP Apps: the HTML view a tool names in `_meta.ui.resourceUri`. The agent's
 * CLI holds the real connection, so Argus opens a short one of its own to the
 * same server to list the tools and read the view.
 */

import type { McpServers } from "@argus/agent-runner";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import type { ClientCapabilities } from "@modelcontextprotocol/sdk/types.js";
import { warn } from "@argus/host/logger";
import { hostPlatform } from "@argus/host/platform";
import { appState } from "../../../state";
import { loadAppSettings } from "../../appSettings/store";
import { capture } from "../../telemetry/telemetry";
import { buildMergedMcpServers } from "../userConfig";
import { type AppServer, appServer, matchMcpTool } from "./serverConfig";
import { CliStdioTransport } from "./stdioTransport";

export interface McpAppResource {
  uri: string;
  html: string;
  connectDomains: string[];
  resourceDomains: string[];
  prefersBorder?: boolean;
}

const UI_EXTENSION = "io.modelcontextprotocol/ui";
const APP_MIME = "text/html;profile=mcp-app";
const TIMEOUT_MS = 15_000;
const MAX_HTML_BYTES = 4 * 1024 * 1024;
const MAX_TOOL_PAGES = 10;
const FRESH_MS = 10 * 60_000;
/** A failed server is retried sooner, but not on every row that asks. */
const FAILED_MS = 60_000;

interface Cached<T> {
  at: number;
  ttl: number;
  value: Promise<T>;
}

/** Tool name → its view's URI, per server config. */
const toolsByServer = new Map<string, Cached<Map<string, string>>>();
const apps = new Map<string, Cached<McpAppResource | null>>();

function fresh<T>(entry: Cached<T> | undefined): entry is Cached<T> {
  return !!entry && Date.now() - entry.at < entry.ttl;
}

export function resetMcpAppCache(): void {
  toolsByServer.clear();
  apps.clear();
}

export async function mcpAppForTool(
  sessionId: string,
  toolName: string,
): Promise<McpAppResource | null> {
  if (loadAppSettings().mcp_apps === false || !toolName.startsWith("mcp__")) {
    return null;
  }
  const worktree = appState.sessions.get(sessionId)?.path ?? null;
  const servers: McpServers = await buildMergedMcpServers(worktree);
  const match = matchMcpTool(toolName, servers);
  const server =
    match && appServer(servers[match.server], worktree ?? undefined);
  if (!match || !server) {
    return null;
  }
  const serverKey = JSON.stringify(server);
  const key = `${serverKey}\0${match.tool}`;
  const cached = apps.get(key);
  if (fresh(cached)) {
    return cached.value;
  }
  const entry: Cached<McpAppResource | null> = {
    at: Date.now(),
    ttl: FRESH_MS,
    value: load(server, serverKey, match.tool).catch((err: Error) => {
      entry.ttl = FAILED_MS;
      warn(`[mcp-apps] ${match.server}: ${err.message}`);
      capture("mcp_app_loaded", {
        outcome: "failed",
        transport: server.transport,
      });

      return null;
    }),
  };
  apps.set(key, entry);

  return entry.value;
}

async function load(
  server: AppServer,
  serverKey: string,
  tool: string,
): Promise<McpAppResource | null> {
  const known = toolsByServer.get(serverKey);
  if (fresh(known) && !(await known.value).has(tool)) {
    return null;
  }
  const app = await withClient(server, async (client) => {
    let uris = fresh(known) ? await known.value : null;
    if (!uris) {
      uris = await listAppTools(client);
      toolsByServer.set(serverKey, {
        at: Date.now(),
        ttl: FRESH_MS,
        value: Promise.resolve(uris),
      });
    }
    const uri = uris.get(tool);

    return uri ? readApp(client, uri) : null;
  });
  if (app) {
    capture("mcp_app_loaded", {
      outcome: "shown",
      transport: server.transport,
    });
  }

  return app;
}

async function withClient<T>(
  server: AppServer,
  fn: (client: Client) => Promise<T>,
): Promise<T> {
  const client = new Client(
    { name: "argus", version: hostPlatform().appVersion() },
    {
      capabilities: {
        extensions: { [UI_EXTENSION]: { mimeTypes: [APP_MIME] } },
      } as ClientCapabilities,
    },
  );
  const transport: Transport =
    server.transport === "http"
      ? new StreamableHTTPClientTransport(new URL(server.url), {
          requestInit: { headers: server.headers },
        })
      : new CliStdioTransport(server);
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`timed out after ${TIMEOUT_MS}ms`)),
      TIMEOUT_MS,
    );
  });
  try {
    return await Promise.race([
      client.connect(transport).then(() => fn(client)),
      timeout,
    ]);
  } finally {
    clearTimeout(timer);
    await client.close().catch(() => undefined);
  }
}

/** `_meta.ui.resourceUri`, or the draft spec's flat `ui/resourceUri`. */
export function resourceUriOf(meta: unknown): string | null {
  const m = meta as
    | { ui?: { resourceUri?: unknown }; "ui/resourceUri"?: unknown }
    | undefined;
  const uri = m?.ui?.resourceUri ?? m?.["ui/resourceUri"];

  return typeof uri === "string" && uri.startsWith("ui://") ? uri : null;
}

async function listAppTools(client: Client): Promise<Map<string, string>> {
  const uris = new Map<string, string>();
  let cursor: string | undefined;
  for (let page = 0; page < MAX_TOOL_PAGES; page++) {
    const res = await client.listTools(cursor ? { cursor } : undefined);
    for (const tool of res.tools) {
      const uri = resourceUriOf(tool._meta);
      if (uri) {
        uris.set(tool.name, uri);
      }
    }
    cursor = res.nextCursor;
    if (!cursor) {
      break;
    }
  }

  return uris;
}

function domains(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((d): d is string => typeof d === "string")
    : [];
}

async function readApp(
  client: Client,
  uri: string,
): Promise<McpAppResource | null> {
  const res = await client.readResource({ uri });
  const content = res.contents.find((c) =>
    (c.mimeType ?? "text/html").toLowerCase().startsWith("text/html"),
  );
  if (!content) {
    return null;
  }
  const html = htmlOf(content);
  if (!html || Buffer.byteLength(html) > MAX_HTML_BYTES) {
    return null;
  }
  const ui = (content._meta as { ui?: Record<string, unknown> } | undefined)
    ?.ui;
  const csp = ui?.csp as Record<string, unknown> | undefined;

  return {
    uri,
    html,
    connectDomains: domains(csp?.connectDomains),
    resourceDomains: domains(csp?.resourceDomains),
    ...(typeof ui?.prefersBorder === "boolean"
      ? { prefersBorder: ui.prefersBorder }
      : {}),
  };
}

function htmlOf(content: { text?: unknown; blob?: unknown }): string | null {
  if (typeof content.text === "string") {
    return content.text;
  }

  return typeof content.blob === "string"
    ? Buffer.from(content.blob, "base64").toString("utf8")
    : null;
}
