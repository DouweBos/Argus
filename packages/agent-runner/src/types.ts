/**
 * Runner-agnostic LLM types.
 *
 * The {@link LlmRunner} interface lets the agent service treat any LLM
 * subprocess (Claude Code, Codex, Gemini, ...) opaquely. Each runner owns its
 * own subprocess, wire protocol, transcript format, and capability set; the
 * agent service only sees the normalized handle.
 *
 * Built-ins: Claude Code, Codex and the ACP agents. Their events share Claude Code's
 * stream-json shape, which every transcript consumer reads.
 */

import type { RunnerChild } from "./child";
import type { InitializeResponse } from "./claudeCode/protocol";

/** What a runner reports as the main turn stops. */
export interface TurnStop {
  /** Live background tasks, or null when it didn't say. */
  tasks: number | null;
  /** Wakeups, loops and crons that will start a turn later, or null when it didn't say. */
  scheduled: number | null;
}

/** MCP server definitions keyed by name, in the CLI's `--mcp-config` shape. */
export type McpServers = Record<string, Record<string, unknown>>;

// ---------------------------------------------------------------------------
// Permission modes
// ---------------------------------------------------------------------------

/**
 * Argus-canonical permission mode names. Each runner ships a translation
 * table to its native vocabulary; the Claude Code runner maps:
 *
 * - `auto` → `auto` (smart classifier)
 * - `ask` → `default`
 * - `review` → `acceptEdits`
 * - `plan` → `plan`
 * - `trusted` → `bypassPermissions`
 */
export type CanonicalPermissionMode =
  | "ask"
  | "auto"
  | "plan"
  | "review"
  | "trusted";

// ---------------------------------------------------------------------------
// Spawn args
// ---------------------------------------------------------------------------

/**
 * Image attachment to include in a user message. Mirrors the wire-format
 * used by Claude Code today; future runners may need to translate.
 */
export interface ImageAttachment {
  /** Base64-encoded image data (no data-URL prefix). */
  data: string;
  /** MIME type, e.g. `image/png`, `image/jpeg`. */
  media_type: string;
}

/**
 * Pre-decision hook invoked when the runner receives a tool-use permission
 * request. The agent service uses this to inject device-acquisition logic
 * into Bash invocations (e.g. `conductor` with no `--device`).
 *
 * Returning a plain `null` value tells the runner to continue with the
 * normal auto-approval / forward-to-renderer flow. Returning an object
 * means the agent service has *already* handled the request — the runner
 * must not auto-approve or forward it. The agent service is responsible
 * for eventually writing the response back via `respondToPermission` (or
 * a similar mechanism).
 *
 * Returning `{ rewriteInput }` tells the runner to mutate the request's
 * `input` payload (e.g. splice `--device <UDID>` into the Bash command)
 * and then continue the normal auto-approval / forward flow.
 */
export type PermissionPreHook = (req: {
  toolName: string;
  toolUseId: string;
  input: Record<string, unknown>;
  rawRequest: unknown;
  /** Send the auto-approval JSON to the runner's stdin. */
  approveRaw: (jsonLine: string) => void;
}) =>
  | { kind: "handled" }
  | { kind: "rewrite-input"; input: Record<string, unknown> }
  | null;

export interface LlmRunnerSpawnArgs {
  agentId: string;
  sessionId: string;
  cwd: string;
  /** More directories the agent may read and write besides `cwd`: a cross-project session's other worktrees. */
  additionalDirectories?: string[];
  /** Resolved model id (runner-specific). `null` = let runner pick. */
  model: string | null;
  /**
   * Permission mode. For Phase 1 we accept either canonical names or
   * runner-native names — the Claude runner translates canonical and passes
   * native through as-is. Callers above the runner should migrate to
   * canonical over time.
   */
  permissionMode: CanonicalPermissionMode | string | null;
  /** Runner-defined resume token (Claude Code: a session UUID). */
  resumeRef: string | null;
  /** Combined system prompt (runner-agnostic; renderer-side instructions). */
  systemPrompt: string;
  /**
   * Context every subagent the agent spawns gets at start (Claude Code: the
   * `SubagentStart` hook), since the system prompt only reaches the main loop.
   */
  subagentContext?: string;
  /** MCP server map. Runner ignores when capabilities.supportsMcp is false. */
  mcpServers: McpServers;
  /** Path to the per-agent debug log file the runner should write to. */
  debugLogPath: string;
  /** Environment variables to pass to the child. */
  env: NodeJS.ProcessEnv;
  /**
   * Optional pre-decision hook for tool-use permission requests. See the
   * {@link PermissionPreHook} doc.
   */
  permissionPreHook?: PermissionPreHook;
  /** "Always allow" rules the agent was given before this child. */
  allowRules?: string[];
  /**
   * Tool patterns the runner must refuse outright, e.g. `Bash(git push:*)`.
   * Enforced by the runner itself, ahead of any permission mode.
   */
  disallowedTools?: string[];
  /** Start it through the agent daemon, so it outlives the host. */
  durable?: boolean;
}

/** What a runner needs to take back a process an earlier host started. */
export interface RunnerAttachState {
  /** The handshake the process already did with that host. */
  initializeResponse: InitializeResponse | null;
}

// ---------------------------------------------------------------------------
// Capabilities
// ---------------------------------------------------------------------------

export interface RunnerCapabilities {
  /** Whether the runner accepts an `--mcp-config` style server map. */
  supportsMcp: boolean;
  /**
   * Whether a chat can be rewound or forked at a turn: natively through
   * `forkTranscript`, or by seeding a fresh agent with the history.
   */
  supportsTranscriptFork: boolean;
  /** Whether the runner supports mid-session model switching. */
  supportsSetModel: boolean;
  /** Whether the runner supports mid-session permission-mode switching. */
  supportsSetPermissionMode: boolean;
  /** Whether the runner supports mid-session reasoning-effort switching. */
  supportsSetEffort: boolean;
  /** Whether the runner supports a graceful interrupt without killing. */
  supportsInterrupt: boolean;
  /** Whether a running agent can be asked a side question (a read-only run on its history). */
  supportsSideQuestion: boolean;
  /** Whether a message sent mid-turn joins the running turn instead of stopping it. */
  supportsMidTurnMessages?: boolean;
}

// ---------------------------------------------------------------------------
// Runner handle (one per spawned agent)
// ---------------------------------------------------------------------------

/**
 * Permission decision passed from the agent service back to the runner.
 */
export interface PermissionDecisionInput {
  toolUseId: string;
  decision: "allow" | "deny";
  allowRule?: string;
  allowAll?: boolean;
  denyMessage?: string;
}

/**
 * Events emitted by a runner handle. Phase 1 keeps the underlying readline
 * loop's "raw JSON line forwarded to renderer" behavior — `stream-event`
 * fires once per non-control line as a string.
 */
export interface LlmRunnerHandleEvents {
  /** Raw JSON line emitted by the underlying CLI (one per stream-json event). */
  "stream-event": [line: string];
  /** Process stderr line. */
  stderr: [line: string];
  /** Process exited; payload is the exit code (0 on clean exit). */
  exit: [code: number];
}

export interface RunnerMcpServerStatus {
  name: string;
  status: string;
  source: string | null;
  toolCount: number | null;
  error: string | null;
  /** The server's tools with their MCP annotations; absent when the runner can't say. */
  tools?: RunnerMcpTool[];
}

/** One MCP tool as the server describes it; null hints mean the server gave none. */
export interface RunnerMcpTool {
  name: string;
  readOnly: boolean | null;
  destructive: boolean | null;
}

/** What a client can do to one of an agent's MCP servers. */
export type RunnerMcpControl =
  | { action: "disable" | "enable" | "reconnect" | "sign_in"; server: string }
  | { action: "finish_sign_in"; server: string; callbackUrl: string };

export interface RunnerMcpControlResult {
  /** The page to sign in on; null when nothing is left to do there. */
  authUrl: string | null;
  /** The CLI waits for the sign-in to land on its own callback; false for claude.ai connectors. */
  callbackExpected: boolean;
}

export interface LlmRunnerHandle {
  readonly runnerId: string;
  /** Listen for runner events. */
  on: ((
    event: "exit",
    cb: (code: number, signal?: string | null) => void,
  ) => void) &
    ((event: "capabilities", cb: (payload: unknown) => void) => void) &
    ((event: "permission-cancel", cb: (payload: unknown) => void) => void) &
    ((event: "permission-request", cb: (payload: unknown) => void) => void) &
    ((event: "stderr", cb: (line: string) => void) => void) &
    ((event: "stream-event", cb: (line: string) => void) => void) &
    ((event: "turn-stop", cb: (stop: TurnStop) => void) => void);
  /**
   * Send a user prompt + optional image attachments. `steer` asks for it to
   * reach the turn in flight now; a runner that can't inject mid-turn cancels
   * the turn and runs it next.
   */
  send: (
    message: string,
    images?: ImageAttachment[],
    opts?: { steer?: boolean },
  ) => void;
  /** Gracefully interrupt the in-flight turn (process stays alive). */
  interrupt: () => Promise<void>;
  /** Switch the active model mid-session. */
  setModel: (model: string) => Promise<void>;
  /** Switch the permission mode mid-session. */
  setPermissionMode: (mode: CanonicalPermissionMode | string) => Promise<void>;
  /**
   * Switch the reasoning-effort level mid-session. Pass `null` to clear back
   * to the model's default. Runners that don't support effort should treat
   * this as a no-op.
   */
  setEffort: (level: string | null) => Promise<void>;
  /**
   * Whether the agent can reach HTTP MCP servers (Argus's own). Absent means
   * it can; ACP agents only know after their handshake.
   */
  reachesHttpMcp?: () => boolean;
  /** Live status of every MCP server the CLI loaded; absent when it can't report. */
  mcpStatus?: () => Promise<RunnerMcpServerStatus[]>;
  /** Reconnect, toggle or sign in to one MCP server; absent when the runner can't. */
  mcpControl?: (request: RunnerMcpControl) => Promise<RunnerMcpControlResult>;
  /** Respond to a previously-emitted permission request. */
  respondToPermission: (decision: PermissionDecisionInput) => void;
  /** Kill the underlying child process; resolves once it exits. */
  kill: () => Promise<void>;
  /** Capabilities snapshot (post-initialize, may be null until handshake). */
  initializeResponse: () => InitializeResponse | null;
  /** Wait for the runner's initialize handshake to complete. */
  waitForInit: () => Promise<void>;
  /** Dispose any handler-side state (does not kill the child). */
  cleanup: () => void;
}

// ---------------------------------------------------------------------------
// Runner (singleton, one per registered LLM CLI)
// ---------------------------------------------------------------------------

export interface PreflightOk {
  ok: true;
  binPath: string;
}
export interface PreflightFail {
  ok: false;
  reason: string;
}
export type PreflightResult = PreflightFail | PreflightOk;

/** How a runner's CLI gets onto a computer and signed in, for the picker's setup. */
export interface RunnerSetup {
  /** Shell command that installs the CLI, when there is one. */
  installCommand: string | null;
  /** Page to install it from, when it has no command. */
  installUrl: string | null;
  /** Shell command that signs in, run in a terminal after installing. */
  loginCommand: string | null;
  /** Shell command that signs out, when the CLI has one. */
  logoutCommand?: string | null;
}

/** Who a runner's CLI says it's signed in as; null when it can't tell. */
export interface RunnerAuthProbe {
  signedIn: boolean | null;
  /** Email, account or plan, when the CLI reports one. */
  account: string | null;
}

export interface OneShotArgs {
  prompt: string;
  timeoutMs?: number;
  cwd?: string;
  source: string;
  /** Override the runner's default one-shot model. */
  model?: string;
  /** Override the terse default system prompt. */
  systemPrompt?: string;
  /** Environment for the child. Defaults to the main process env. */
  env?: NodeJS.ProcessEnv;
}

/**
 * Model a runner offers up front. Runners that only learn their model list
 * from a live handshake (Claude Code) omit this; derived runners declare it
 * so the picker can list gateway models the CLI knows nothing about.
 */
export interface RunnerModelOption {
  /** Model id passed to the CLI. */
  value: string;
  displayName: string;
  description?: string;
}

export interface ForkTranscriptArgs {
  /** Source agent's resume ref (e.g. Claude Code session UUID). */
  sourceRef: string;
  /** Source cwd that owns the transcript on disk. */
  sourceCwd: string;
  /** Destination cwd (often same as source for in-place fork). */
  destCwd: string;
  /** Branch label propagated into the new transcript. */
  destBranch: string;
  /** Cutoff timestamp (ms since epoch) within the transcript. */
  cutoffTimestampMs: number;
  /** Real user-turn index to keep through (inclusive). */
  keepTurnNumber: number;
  /** Environment for any helper process the fork needs. */
  env?: NodeJS.ProcessEnv;
}

export interface LlmRunner {
  readonly id: string;
  readonly displayName: string;
  /** Set on runners derived from an official one via user config. */
  readonly isCustom?: boolean;
  /** Official runner a derived runner delegates to. */
  readonly baseRunnerId?: string;
  /** Optional: the agent's own SVG mark (e.g. a registry `icon.svg`); sanitized before any client sees it. */
  readonly iconSvg?: string;
  capabilities: () => RunnerCapabilities;
  /** Optional: models to offer before (or instead of) the handshake list. */
  models?: () => RunnerModelOption[];
  /** Optional: model used when no level of the cascade pinned one. */
  defaultModel?: () => string | null;
  preflight: () => Promise<PreflightResult>;
  /** Optional: how to install and sign in, when Argus can do it for you. */
  setup?: () => RunnerSetup;
  /** Optional: asks the installed CLI whether it's signed in, without prompting. */
  authStatus?: () => Promise<RunnerAuthProbe>;
  spawn: (args: LlmRunnerSpawnArgs) => Promise<LlmRunnerHandle>;
  /**
   * Optional: wrap a process an earlier host started (the agent daemon kept
   * it), skipping the handshake it already did. Without it such agents are
   * stopped when the host restarts.
   */
  attach?: (
    args: LlmRunnerSpawnArgs,
    child: RunnerChild,
    state: RunnerAttachState,
  ) => LlmRunnerHandle;
  /** One-shot title/slug invocation (replaces direct claudePrint). */
  oneShot: (args: OneShotArgs) => Promise<string | null>;
  /**
   * Optional: fork the transcript natively at a turn boundary. Without it (or
   * when it fails) a rewind or fork seeds a fresh agent with the history.
   */
  forkTranscript?: (
    args: ForkTranscriptArgs,
  ) => Promise<{ resumeRef: string | null }>;
  /**
   * Optional: the resume ref of the newest conversation this runner left in a
   * cwd. Lets a finished agent be picked back up without the renderer having
   * been there to remember its id.
   */
  latestTranscriptRef?: (cwd: string) => Promise<string | null>;
}
