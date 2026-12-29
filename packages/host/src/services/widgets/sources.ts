/**
 * A widget's data, fetched on the host: a shell command that prints JSON, a
 * tool on an MCP server the host's agents already load, or Argus's own state.
 */

import { killTree } from "@argus/host-kit";
import type { WidgetDataset, WidgetSource } from "@argus/remote-protocol";
import { spawn } from "node:child_process";
import path from "node:path";
import { appState } from "../../state";
import { agentName, sessionName } from "../agent/agentName";
import { listAutomations } from "../automation/manager";
import { scriptShell } from "../terminal/shells";

export const SOURCE_TIMEOUT_MS = 30_000;
const MAX_OUTPUT = 2 * 1024 * 1024;

/** Why a refresh failed, as telemetry buckets it. */
export type SourceFailure = "exit" | "not_json" | "timeout" | "unavailable";

export class SourceError extends Error {
  constructor(
    message: string,
    readonly reason: SourceFailure,
  ) {
    super(message);
  }
}

function lastLine(output: string): string {
  return (
    output
      .split(/[\r\n]+/)
      .map((l) => l.trim())
      .filter(Boolean)
      .pop()
      ?.slice(0, 300) ?? ""
  );
}

export function parseJson(output: string): unknown {
  try {
    return JSON.parse(output);
  } catch {
    throw new SourceError("The command didn't print JSON.", "not_json");
  }
}

/** Run in its own process group, so a timeout takes down what it spawned too. */
export function runCommand(
  command: string,
  cwd: string,
  timeoutMs = SOURCE_TIMEOUT_MS,
): Promise<unknown> {
  const [shell, args] = scriptShell(command);

  return new Promise((resolve, reject) => {
    const child = spawn(shell, args, {
      cwd,
      env: process.env,
      detached: process.platform !== "win32",
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    child.stdout.on("data", (d: Buffer) => {
      stdout = (stdout + d.toString()).slice(0, MAX_OUTPUT);
    });
    child.stderr.on("data", (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-4096);
    });
    const timer = setTimeout(() => {
      timedOut = true;
      if (child.pid) {
        killTree(child.pid, "SIGKILL");
      }
    }, timeoutMs);
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(new SourceError(`Couldn't start: ${e.message}`, "unavailable"));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (timedOut) {
        reject(
          new SourceError(`Took longer than ${timeoutMs / 1000} s.`, "timeout"),
        );
      } else if (code !== 0) {
        const why = lastLine(stderr) || lastLine(stdout);
        reject(
          new SourceError(
            `Exited with code ${code ?? 1}${why ? `: ${why}` : "."}`,
            "exit",
          ),
        );
      } else {
        try {
          resolve(parseJson(stdout));
        } catch (e) {
          reject(e);
        }
      }
    });
  });
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () =>
        reject(new SourceError(`Took longer than ${ms / 1000} s.`, "timeout")),
      ms,
    );
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

interface ToolResult {
  structuredContent?: unknown;
  content?: { type: string; text?: string }[];
  isError?: boolean;
}

/** Call one tool on a server from the user's MCP config. */
async function callMcp(
  source: Extract<WidgetSource, { kind: "mcp" }>,
): Promise<unknown> {
  const { buildMergedMcpServers } = await import("../mcp/userConfig");
  const servers = await buildMergedMcpServers(source.repo_root);
  const config = servers[source.server] as
    | {
        command?: string;
        args?: string[];
        env?: Record<string, string>;
        url?: string;
        headers?: Record<string, string>;
      }
    | undefined;
  if (!config) {
    throw new SourceError(
      `No MCP server named "${source.server}" is set up on this computer.`,
      "unavailable",
    );
  }
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const client = new Client({ name: "argus-widgets", version: "1.0.0" });
  let transport;
  if (config.url) {
    const { StreamableHTTPClientTransport } =
      await import("@modelcontextprotocol/sdk/client/streamableHttp.js");
    transport = new StreamableHTTPClientTransport(new URL(config.url), {
      requestInit: { headers: config.headers ?? {} },
    });
  } else if (config.command) {
    const { StdioClientTransport } =
      await import("@modelcontextprotocol/sdk/client/stdio.js");
    transport = new StdioClientTransport({
      command: config.command,
      args: config.args ?? [],
      env: { ...(process.env as Record<string, string>), ...config.env },
      cwd: source.repo_root ?? undefined,
      stderr: "ignore",
    });
  } else {
    throw new SourceError(
      `The "${source.server}" server has neither a command nor a URL.`,
      "unavailable",
    );
  }
  try {
    await withTimeout(client.connect(transport), SOURCE_TIMEOUT_MS);
    const result = (await withTimeout(
      client.callTool({ name: source.tool, arguments: source.arguments }),
      SOURCE_TIMEOUT_MS,
    )) as ToolResult;
    const text = result.content?.find((c) => c.type === "text")?.text ?? "";
    if (result.isError) {
      throw new SourceError(lastLine(text) || "The tool failed.", "exit");
    }

    return result.structuredContent ?? parseJson(text);
  } finally {
    client.close().catch(() => undefined);
  }
}

function projectName(repoRoot: string): string {
  return path.basename(repoRoot);
}

/** Argus's own state, shaped for bindings. */
export async function argusData(dataset: WidgetDataset): Promise<unknown> {
  switch (dataset) {
    case "agents": {
      const agents = [...appState.agents.values()]
        .filter((a) => appState.sessions.get(a.sessionId)?.kind !== "assistant")
        .map((a) => {
          const session = appState.sessions.get(a.sessionId);

          return {
            title: agentName(a.agentId, a.sessionId),
            project: session ? projectName(session.repo_root) : null,
            status: a.status,
            needs_you: a.status === "requires_action",
            active_at: a.lastEventAt,
          };
        })
        .filter((a) => a.status === "running" || a.needs_you);
      const projects = new Map<
        string,
        { name: string; running: number; waiting: number }
      >();
      for (const agent of agents) {
        const name = agent.project ?? "Other";
        const row = projects.get(name) ?? { name, running: 0, waiting: 0 };
        if (agent.needs_you) {
          row.waiting++;
        } else {
          row.running++;
        }
        projects.set(name, row);
      }

      return {
        running: agents.filter((a) => !a.needs_you).length,
        waiting: agents.filter((a) => a.needs_you).length,
        agents,
        projects: [...projects.values()],
      };
    }
    case "sessions": {
      const sessions = [...appState.sessions.values()]
        .filter((s) => s.kind === "worktree")
        .map((s) => ({
          name: sessionName(s),
          project: projectName(s.repo_root),
          branch: s.branch ?? null,
        }));

      return { count: sessions.length, sessions };
    }
    case "automations": {
      const automations = listAutomations().map((a) => ({
        name: a.name,
        enabled: a.enabled,
        next_run_at: a.next_run_at,
        last_run_at: a.last_run_at,
      }));

      return {
        count: automations.length,
        enabled: automations.filter((a) => a.enabled).length,
        automations,
      };
    }
    case "usage": {
      const { getClaudeUsageSummary } = await import("../usage/summary");
      const week = await getClaudeUsageSummary("7d");

      return {
        spend_week: week.cost.total,
        sessions_week: week.sessions,
        tokens_week: week.tokens.processed,
        days: week.series.map((p) => ({ at: p.start, cost: p.cost_usd })),
        runners: (week.runners ?? []).map((r) => ({
          name: r.label,
          cost: r.cost_usd,
        })),
      };
    }
  }
}

export async function fetchSource(source: WidgetSource): Promise<unknown> {
  switch (source.kind) {
    case "command":
      return runCommand(source.command, source.repo_root);
    case "mcp":
      return callMcp(source);
    case "argus":
      return argusData(source.dataset);
    case "none":
      return source.data ?? {};
  }
}
