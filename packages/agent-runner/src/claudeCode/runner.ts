/**
 * Claude Code runner.
 *
 * Wraps the Claude Code CLI (`claude --print --output-format stream-json
 * --input-format stream-json --verbose --permission-prompt-tool stdio`)
 * behind the runner-agnostic {@link LlmRunner} interface.
 */

import type { RunnerChild } from "../child";
import type {
  LlmRunner,
  LlmRunnerSpawnArgs,
  LlmRunnerHandle,
  OneShotArgs,
  ForkTranscriptArgs,
  PreflightResult,
  RunnerSetup,
  RunnerCapabilities,
  RunnerAttachState,
} from "../types";
import { info } from "@argus/host-kit";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { spawnRunnerChild } from "../spawnChild";
import { ClaudeCodeHandle } from "./handle";
import { runClaudePrint } from "./oneShot";
import { toClaudePermissionMode } from "./permissionModes";
import {
  ensureClaudeTranscriptAt,
  forkClaudeSessionFile,
  latestClaudeSessionId,
} from "./transcriptFork";

const execFileAsync = promisify(execFile);

const CLAUDE_BIN = "claude";

/**
 * The CLI turns its Artifact tools off for `--print` runs unless asked. Argus
 * shows them in its own panel, so the CLI must not open a browser as well.
 */
export function artifactEnv(enabled: boolean): Record<string, string> {
  return {
    CLAUDE_CODE_ARTIFACT: enabled ? "1" : "0",
    CLAUDE_CODE_ARTIFACT_AUTO_OPEN: "0",
  };
}

// Opt in to `session_state_changed` — the CLI's own busy/idle signal,
// which stays `running` through background work after a `result`.
function claudeEnv(
  args: LlmRunnerSpawnArgs,
  artifacts: boolean,
): NodeJS.ProcessEnv {
  return {
    ...(args.env ?? process.env),
    CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS: "1",
    ...artifactEnv(artifacts),
  };
}

/** The settings a spawn reads, asked for on every spawn so changes apply to the next agent. */
export interface ClaudeCodeSettings {
  /** Keep the CLI's Artifact tools on. */
  artifacts: boolean;
  /** Stream partial assistant messages (`--include-partial-messages`). */
  partialMessages: boolean;
}

export interface ClaudeCodeRunnerOptions {
  settings?: () => ClaudeCodeSettings;
}

const DEFAULT_SETTINGS: ClaudeCodeSettings = {
  artifacts: true,
  partialMessages: true,
};

export class ClaudeCodeRunner implements LlmRunner {
  readonly id = "claude-code";
  readonly displayName = "Claude Code";
  private readonly settings: () => ClaudeCodeSettings;

  constructor(opts: ClaudeCodeRunnerOptions = {}) {
    this.settings = opts.settings ?? (() => DEFAULT_SETTINGS);
  }

  capabilities(): RunnerCapabilities {
    return {
      supportsMcp: true,
      supportsTranscriptFork: true,
      supportsSetModel: true,
      supportsSetPermissionMode: true,
      supportsSetEffort: true,
      supportsInterrupt: true,
      supportsSideQuestion: true,
      supportsMidTurnMessages: true,
    };
  }

  async preflight(): Promise<PreflightResult> {
    try {
      const { stdout } = await execFileAsync("which", [CLAUDE_BIN]);
      const resolved = stdout.trim();
      if (!resolved) {
        return {
          ok: false,
          reason: `Claude Code CLI (\`${CLAUDE_BIN}\`) not found on PATH. Install it first: https://docs.anthropic.com/en/docs/claude-code`,
        };
      }

      return { ok: true, binPath: resolved };
    } catch {
      return {
        ok: false,
        reason: `Claude Code CLI (\`${CLAUDE_BIN}\`) not found on PATH. Install it first: https://docs.anthropic.com/en/docs/claude-code`,
      };
    }
  }

  setup(): RunnerSetup {
    return {
      installCommand: "npm install -g @anthropic-ai/claude-code",
      installUrl: null,
      // Signing in goes through Settings → Accounts, which keeps one config per account.
      loginCommand: null,
    };
  }

  async spawn(args: LlmRunnerSpawnArgs): Promise<LlmRunnerHandle> {
    const cliArgs: string[] = [
      "--print",
      "--output-format",
      "stream-json",
      "--input-format",
      "stream-json",
      "--verbose",
      "--debug-file",
      args.debugLogPath,
      "--permission-prompt-tool",
      "stdio",
    ];
    const settings = this.settings();
    if (settings.partialMessages) {
      cliArgs.push("--include-partial-messages");
    }

    if (args.model) {
      cliArgs.push("--model", args.model);
    }
    const nativeMode = toClaudePermissionMode(args.permissionMode);
    if (nativeMode) {
      cliArgs.push("--permission-mode", nativeMode);
    }
    for (const dir of args.additionalDirectories ?? []) {
      cliArgs.push("--add-dir", dir);
    }
    if (args.disallowedTools && args.disallowedTools.length > 0) {
      cliArgs.push("--disallowed-tools", ...args.disallowedTools);
    }
    if (args.resumeRef) {
      try {
        ensureClaudeTranscriptAt(args.cwd, args.resumeRef);
      } catch {
        // The CLI reports a missing transcript itself.
      }
      cliArgs.push("--resume", args.resumeRef);
    }
    if (Object.keys(args.mcpServers).length > 0) {
      cliArgs.push(
        "--mcp-config",
        JSON.stringify({ mcpServers: args.mcpServers }),
      );
    }

    const child = await spawnRunnerChild(CLAUDE_BIN, cliArgs, {
      cwd: args.cwd,
      env: claudeEnv(args, settings.artifacts),
      durable: args.durable
        ? { agentId: args.agentId, protocol: "stream-json" }
        : undefined,
    });

    info(`[agent:${args.agentId}] debug log: ${args.debugLogPath}`);

    if (!child.stdin || !child.stdout || !child.stderr) {
      throw `Failed to acquire stdio pipes for agent ${args.agentId}`;
    }

    return new ClaudeCodeHandle({
      agentId: args.agentId,
      child,
      stdin: child.stdin,
      combinedSystemPrompt: args.systemPrompt,
      allowRules: args.allowRules,
      resumed: Boolean(args.resumeRef),
      subagentContext: args.subagentContext,
      permissionPreHook: args.permissionPreHook,
    });
  }

  attach(
    args: LlmRunnerSpawnArgs,
    child: RunnerChild,
    state: RunnerAttachState,
  ): LlmRunnerHandle {
    if (!child.stdin) {
      throw `Failed to acquire stdio pipes for agent ${args.agentId}`;
    }

    return new ClaudeCodeHandle({
      agentId: args.agentId,
      child,
      stdin: child.stdin,
      combinedSystemPrompt: args.systemPrompt,
      allowRules: args.allowRules,
      resumed: true,
      subagentContext: args.subagentContext,
      permissionPreHook: args.permissionPreHook,
      attached: { initializeResponse: state.initializeResponse },
    });
  }

  async oneShot(args: OneShotArgs): Promise<string | null> {
    return runClaudePrint(args);
  }

  async forkTranscript(
    args: ForkTranscriptArgs,
  ): Promise<{ resumeRef: string | null }> {
    const newSessionId = await forkClaudeSessionFile({
      sourceCwd: args.sourceCwd,
      sourceSessionId: args.sourceRef,
      destCwd: args.destCwd,
      destBranch: args.destBranch,
      forkTimestampMs: args.cutoffTimestampMs,
      forkTurnNumber: args.keepTurnNumber,
    });

    return { resumeRef: newSessionId };
  }

  async latestTranscriptRef(cwd: string): Promise<string | null> {
    return latestClaudeSessionId(cwd);
  }
}
