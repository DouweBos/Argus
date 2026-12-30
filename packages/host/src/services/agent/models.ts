/**
 * Data types for the LLM agent lifecycle.
 */

import type { BackgroundState } from "./backgroundState";
import type { McpToolHints } from "./mcpToolName";
import type { RuntimePlatform } from "../session/models";
import type { ToolId } from "../tools/types";
import type {
  InitializeResponse,
  LlmRunner,
  LlmRunnerHandle,
} from "@argus/agent-runner";
import type {
  AgentStopReason,
  RemoteMcpServerStatus,
} from "@argus/remote-protocol";

// ---------------------------------------------------------------------------
// AgentStatus
// ---------------------------------------------------------------------------

/** Lifecycle state of a Claude Code agent process. */
export type AgentStatusValue =
  | "error"
  | "idle"
  | "requires_action"
  | "running"
  | "stopped";

// ---------------------------------------------------------------------------
// AgentSession
// ---------------------------------------------------------------------------

/** Captured result from the final `type: "result"` stream-json event. */
export interface AgentResult {
  subtype: "error" | "success";
  result?: string;
  total_cost_usd: number;
  duration_ms: number;
}

/**
 * The CLI reports API failures like a spent usage limit as `subtype: "success"`
 * with `is_error: true`, and real failures as `error_max_turns`,
 * `error_during_execution`, … — so the subtype alone can't be trusted.
 */
export function resultSubtype(event: {
  subtype?: string;
  is_error?: boolean;
}): AgentResult["subtype"] {
  return event.is_error === true || event.subtype?.startsWith("error")
    ? "error"
    : "success";
}

/**
 * A live session wrapping an LLM runner subprocess (Claude Code today).
 *
 * The runner-specific child process, stdin pipe, and control protocol live
 * behind {@link LlmRunnerHandle}. Because Node.js IPC handlers are
 * single-threaded there is no need for a Mutex wrapper around the handle.
 */
export interface AgentSession {
  /** Unique identifier for this agent instance. */
  agentId: string;
  /** Session this agent is attached to. */
  sessionId: string;
  /** The runner that spawned this agent. */
  runner: LlmRunner;
  /** Runtime handle owning the subprocess + wire protocol. */
  handle: LlmRunnerHandle;
  /** Current status, updated when the process exits. */
  status: AgentStatusValue;
  /** Agent that spawned this one via MCP `spawn_agent` (null for user-initiated). */
  parentAgentId: string | null;
  /** The parent asked for a callback note each time this agent stops (`notify_parent`). */
  notifyParent?: boolean;
  /** This stop's callback went out or was skipped; cleared when the agent runs again. */
  parentCallbackDone?: boolean;
  /**
   * Unix ms timestamp captured when this agent session was first created.
   * Preserved across restore-at-turn respawns so the agent's creation time
   * is stable through the agent's lifetime.
   */
  createdAt: number;
  /**
   * Unix ms timestamp of the most recent stdout line received from the CLI
   * subprocess. Bumped on every event regardless of type (assistant message,
   * tool use, tool result, system event, etc.). Used by `agent_vitals` to
   * surface "time since last activity" so an orchestrator can spot a stuck
   * child without scanning its transcript.
   */
  lastEventAt: number;
  /**
   * Total number of tool-use blocks observed in assistant stream events for
   * this agent's lifetime. Independent of `turnsCompleted` — a single turn
   * can fan out into many tool calls. Lets `agent_vitals` distinguish a
   * model that's actively iterating (idle status, but tool count climbing
   * across calls) from one that has truly parked.
   */
  toolUsesTotal: number;
  /**
   * Cumulative USD spend across this agent's turns. `AgentResult` carries one
   * turn; this is what an automation's cost ceiling is measured against.
   */
  costUsd: number;
  /** Cumulative tokens (input, cached and output) the runner reported across turns. */
  tokensTotal?: number;
  /**
   * Unix ms timestamp of the most recent observed tool-use block, or null if
   * the agent has not made any tool calls yet. Reads better than
   * `lastEventAt` for "is this child making forward progress" because it
   * filters out chatty system/control events that don't represent work.
   */
  lastToolUseAt: number | null;
  /**
   * Name of the most recently observed tool (e.g. `Edit`, `Bash`, `Read`)
   * or null if no tool has been used yet. Captured opportunistically from
   * the assistant stream — not authoritative beyond the most recent event.
   */
  lastToolName: string | null;
  /** Captured when the agent emits its final `type: "result"` event. */
  resultSummary: AgentResult | null;
  /** Resolved model id from the CLI's `init` event, e.g. `claude-opus-5-5`. */
  resolvedModel?: string | null;
  /** Context window in tokens, as the CLI reported it on the last `result`. */
  contextWindow?: number | null;
  /**
   * Resolvers for callers waiting on this agent to exit (e.g. `wait_for_agent`).
   * Each entry is called with the exit code when the process closes.
   */
  exitWaiters: ((exitCode: number) => void)[];
  /**
   * Resolvers for callers waiting on the current turn to finish (status
   * transitioning to `idle`). Fired when the CLI emits a
   * `session_state_changed` event with `state: "idle"`, or on `result` for
   * CLIs that don't emit state events.
   */
  turnWaiters: ((status: AgentStatusValue) => void)[];
  /**
   * The CLI has sent a `session_state_changed`, so it owns `status`. Until
   * then (older CLIs) a `result` stands in for the idle transition.
   */
  emitsSessionState: boolean;
  /**
   * Number of turns that have transitioned running → idle. Used by
   * `wait_for_agent` to distinguish a freshly spawned agent (idle but
   * never ran) from one that has finished a turn.
   */
  turnsCompleted: number;
  /**
   * Number of prompts sent to the CLI that have not yet emitted a final
   * `result` event. The CLI can briefly flip `session_state_changed` to
   * `idle` between tool calls within a single turn, so process status alone
   * understates "is this agent currently doing work". Anything that observes
   * activity from outside the renderer (tray, vitals) should treat
   * `inflightPrompts > 0` as live work in addition to `running` /
   * `requires_action` statuses.
   */
  inflightPrompts: number;
  /**
   * When true, suppresses `agent:status` emissions to the renderer. Used
   * during restore-at-turn: between kill and new-child-ready, we don't want
   * transient idle/stopped signals to flicker the UI's activity indicator.
   * Cleared once the respawn is complete and pending work is queued.
   */
  suppressStatus?: boolean;
  /**
   * Model id that this agent was spawned with (e.g. `claude-opus-4-7` or
   * `claude-opus-4-7[1m]`), or null if the CLI default was used. Persisted
   * across `restoreAgentAtTurn` respawns and updated by `setAgentModel` so
   * any restart re-passes `--model` and we don't accidentally drop variant
   * suffixes (notably `[1m]`) that aren't preserved in the JSONL transcript.
   */
  model: string | null;
  /**
   * Permission mode the agent was last spawned with (canonical name, e.g.
   * `auto` / `ask` / `plan` / `review` / `trusted`). Recorded so taking a warm
   * spare can skip a redundant runtime `set_permission_mode` when the
   * requested mode matches the spawn-time mode. Most modes (including `auto`)
   * can be switched at runtime via the control protocol; `trusted`
   * (`bypassPermissions`) is still spawn-only.
   */
  permissionMode?: string | null;
  /** Effort last set on the agent; null keeps the model's default. Carried into a fork or resume. */
  effort?: string | null;
  /**
   * History the agent started without (a rewind or fork its runner couldn't
   * fork natively), sent ahead of its next message.
   */
  pendingSeed?: string;
  /** Told to the agent ahead of its next message, e.g. that its chat moved worktrees. */
  pendingNote?: string;
  /**
   * Mode the agent was in immediately before transitioning into `plan` —
   * stashed so that approving `ExitPlanMode` can restore the pre-plan mode
   * (e.g. `auto`) instead of leaving the agent stuck in the CLI's post-plan
   * default ("ask"). Cleared when the agent leaves plan mode by any path.
   * Null when the agent was spawned directly in `plan`, in which case
   * exit-plan-restore falls back to the system default.
   */
  prePlanPermissionMode?: string | null;
  /**
   * Its process was let go while it was idle: `handle` is that dead child's,
   * and the next send resumes the conversation. Not a status.
   */
  paused?: boolean;
  /** Since when nothing has stood in the way of pausing it; not `lastEventAt`. */
  idleSince?: number;
  /** What the CLI has going outside its turns. */
  background?: BackgroundState;
  /** Last reported MCP servers, the answer while paused. */
  mcpServers?: RemoteMcpServerStatus[];
  /** Each MCP tool's annotations, by its full `mcp__server__tool` name. */
  mcpToolHints?: Map<string, McpToolHints>;
  /** Spawn-only extras a replacement child gets again. */
  appendSystemPrompt?: string;
  platformsOverride?: RuntimePlatform[];
  /** The "always allow" rules given to the agent so far. */
  allowRules?: string[];
  /** The runner's id for the current conversation; null while it has none. */
  resumeRef?: string | null;
  /** Spawned onto an existing conversation, so it has history before its first turn. */
  resumed?: boolean;
  /** Why it stopped or errored without being asked to; cleared once it runs again. */
  stopReason?: AgentStopReason | null;
  /** What its stderr last said that could explain an exit (disk full, signed out). */
  stderrHint?: "auth" | "disk_full" | null;
  /** Claude account the subprocess was spawned with. */
  accountId?: string;
  /** Spawned with the conductor guide in its prompt and its subagents'. */
  conductorGuide?: boolean;
  /** Spawned with the ticket and design tools section in its prompt. */
  integrationsGuide?: boolean;
  /** Related projects its prompt lists. */
  relatedProjectCount?: number;
  /** What its spawner asked for beyond the defaults; a respawn keeps it. */
  profile?: AgentProfile;
  /** Names its process to the MCP server, which closes its sessions when it exits. */
  spawnId?: string;
}

/** A device handed to an agent at spawn, besides any pool reservation. */
export interface AttachedDevice {
  platform: "android" | "ios";
  /** Simulator UDID or Android serial. */
  id: string;
  name: string;
}

/** Per-agent spawn options that outlive the first spawn. */
export interface AgentProfile {
  devices?: AttachedDevice[];
  /** Tools off for this agent on top of the app and project masks, e.g. `device-control`. */
  disabledTools?: ToolId[];
}

// ---------------------------------------------------------------------------
// AgentInfo
// ---------------------------------------------------------------------------

/**
 * Serialisable agent info returned to the frontend via IPC.
 *
 * Uses snake_case field names to match the frontend types.
 */
export interface AgentInfo {
  agent_id: string;
  session_id: string;
  status: AgentStatusValue;
  parent_agent_id: string | null;
  /** Unix ms timestamp when the agent session was created. */
  created_at: number;
  /**
   * Initialize-response capabilities (commands, models, agents) captured during
   * the CLI handshake. Returned inline so the renderer has them immediately
   * on `start_agent` resolution — the async `agent:capabilities` event fires
   * before renderer listeners are wired up and would otherwise be missed.
   */
  capabilities?: InitializeResponse | null;
  /**
   * Model id the agent is running with (variant suffixes like `[1m]` preserved),
   * or null if the CLI default was used.
   */
  model: string | null;
  /**
   * Runner this agent is bound to. Inherited from the session at spawn, then
   * switchable per agent until its first prompt.
   */
  runner_id: string;
  /** Resumed automatically when the host restarts. */
  pinned?: boolean;
}
