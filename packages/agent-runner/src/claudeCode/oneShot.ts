/**
 * Shared plumbing for one-shot `claude -p` invocations.
 *
 * Every flow that shells out to the Claude Code CLI for a short, structured
 * response (session titles, branch slugs, chat titles) funnels through here
 * so they share timeout, error classification, and user-facing failure
 * notifications. Returns the inner `.result` string on success, or null on
 * any failure (timeout, missing binary, non-zero exit, parse error).
 */

import { emitHostEvent, warn } from "@argus/host-kit";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const CLAUDE_BIN = "claude";
export const DEFAULT_TIMEOUT_MS = 90_000;
const BROADCAST_COOLDOWN_MS = 10_000;

interface PrintResult {
  result?: string;
  is_error?: boolean;
}

export interface RunClaudePrintOptions {
  prompt: string;
  timeoutMs?: number;
  cwd?: string;
  source: string;
  /**
   * Override the haiku system prompt. Defaults to a terse "generate titles
   * and slugs" instruction; longer-form one-shots (PR descriptions, etc.)
   * should pass their own.
   */
  systemPrompt?: string;
  /**
   * Override the model. Defaults to `haiku`. Use `sonnet` for tasks that
   * benefit from longer reasoning (e.g. summarizing a diff into a PR body).
   */
  model?: string;
  /** Environment for the child. Defaults to the main process env. */
  env?: NodeJS.ProcessEnv;
  /** Log a failure without telling the user — for one-shots nobody asked for. */
  quiet?: boolean;
  /** Built-in tools it may use, e.g. `["Read", "Grep", "Glob"]`. Defaults to none. */
  tools?: string[];
  /** Extra directories the tools may read outside `cwd`. */
  addDirs?: string[];
}

let lastBroadcastAt = 0;

/**
 * Turn a raw execFile error into a user-facing message. `code: 143` + `killed`
 * means the timeout fired — the most common cause is an expired Claude Code
 * login where `claude -p` stalls waiting for auth. ENOENT means the `claude`
 * binary isn't on PATH.
 */
function extractResultFromStdout(stdout: unknown): string | null {
  if (typeof stdout !== "string" || !stdout.trim()) {
    return null;
  }
  try {
    const parsed = JSON.parse(stdout) as PrintResult;

    return typeof parsed.result === "string" ? parsed.result.trim() : null;
  } catch {
    return null;
  }
}

function describeClaudeFailure(e: unknown): string {
  const err = e as {
    code?: number | string;
    killed?: boolean;
    stderr?: string;
    stdout?: string;
  };
  if (err?.code === "ENOENT") {
    return "Claude Code CLI (`claude`) not found on PATH. Install it or add it to your shell PATH so Argus can generate session titles.";
  }
  if (err?.killed || err?.code === 143) {
    return "`claude -p` timed out. Your Claude Code login has likely expired — run `claude` in a terminal to re-authenticate. Argus fell back to a branch slug derived from your prompt.";
  }
  const stderr = typeof err?.stderr === "string" ? err.stderr.trim() : "";
  if (/auth|login|credential|unauthori[sz]ed/i.test(stderr)) {
    return "Claude Code authentication failed. Run `claude` in a terminal to re-authenticate. Argus fell back to a branch slug derived from your prompt.";
  }

  const innerResult = extractResultFromStdout(err?.stdout);
  if (innerResult) {
    return `Claude Code title generation failed: ${innerResult}. Argus fell back to a branch slug derived from your prompt.`;
  }

  return `Claude Code title generation failed${stderr ? `: ${stderr}` : ""}. Argus fell back to a branch slug derived from your prompt.`;
}

function broadcastFailure(source: string, e: unknown): void {
  const now = Date.now();
  if (now - lastBroadcastAt < BROADCAST_COOLDOWN_MS) {
    return;
  }
  lastBroadcastAt = now;
  // The host's `notification` event: a toast on every client.
  emitHostEvent("notification", {
    level: "warning",
    message: describeClaudeFailure(e),
    source,
  });
}

export async function runClaudePrint(
  opts: RunClaudePrintOptions,
): Promise<string | null> {
  try {
    // Strip all setting sources (project AND user) so haiku produces a title
    // in one turn instead of loading CLAUDE.md / MCP / hooks / skills /
    // auto-memory and trying to "fix" the project with Bash. Loading `user`
    // also pulled in the user-level memory bank, which routinely pushed the
    // prompt past haiku's input limit and surfaced as a "Prompt is too long"
    // error. No session persistence: these helpers would otherwise leave a
    // transcript per call in ~/.claude/projects.
    const child = execFileAsync(
      CLAUDE_BIN,
      [
        "-p",
        "--no-session-persistence",
        "--model",
        opts.model ?? "haiku",
        "--output-format",
        "json",
        "--tools",
        (opts.tools ?? []).join(","),
        "--setting-sources",
        "",
        "--disable-slash-commands",
        ...(opts.addDirs ?? []).flatMap((dir) => ["--add-dir", dir]),
        "--system-prompt",
        opts.systemPrompt ??
          "You generate short titles and slugs. Reply with only what the user asks for, no tools, no explanation.",
        opts.prompt,
      ],
      {
        timeout: opts.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        maxBuffer: 4 * 1024 * 1024,
        cwd: opts.cwd,
        env: opts.env,
      },
    );
    child.child.stdin?.end();
    const { stdout } = await child;

    const parsed = JSON.parse(stdout) as PrintResult;
    if (parsed.is_error || !parsed.result) {
      return null;
    }

    return parsed.result;
  } catch (e) {
    warn(`${opts.source} failed:`, e);
    if (!opts.quiet) {
      broadcastFailure(opts.source, e);
    }

    return null;
  }
}
