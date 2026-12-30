/**
 * Agent service — runner-agnostic LLM agent orchestration.
 *
 * Was `electron/services/agent/claude.ts`, split in Phase 1 of the LLM
 * routing abstraction so the underlying CLI subprocess + wire protocol live
 * behind {@link LlmRunner}. This module is responsible for:
 *
 * - Resolving a runner via the registry (today: always Claude Code).
 * - Building the per-agent system prompt + runtime section.
 * - MCP injection (gated on {@link RunnerCapabilities.supportsMcp}).
 * - Simulator + browser device acquisition for `can_use_tool` interception.
 * - Tracking `agent_vitals` counters by listening on the runner's
 *   normalized `stream-event` emitter.
 * - Forwarding the runner's events onto the existing IPC channels the
 *   renderer already consumes:
 *     - `agent:event:{agentId}`              raw stream lines
 *     - `agent:exit:{agentId}`               exit code
 *     - `agent:status:{agentId}`             status transitions
 *     - `agent:permission:{agentId}`         permission requests
 *     - `agent:permission-cancel:{agentId}`  permission cancellations
 *     - `agent:capabilities:{agentId}`       initialize response
 *     - `agent:stderr:{agentId}`             stderr lines
 *     - `agent:model-changed:{agentId}`      model swap
 *     - `agent:permission-mode-changed:{agentId}` permission-mode swap
 */

import type {
  AgentInfo,
  AgentProfile,
  AgentResult,
  AgentSession,
  AgentStatusValue,
} from "./models";
import type { NewSpare } from "./spares";
import type { RuntimePlatform, Session, SessionKind } from "../session/models";
import {
  type RunnerChild,
  type PermissionRequestPayload,
  type LlmRunner,
  type LlmRunnerHandle,
  type LlmRunnerSpawnArgs,
  type PermissionPreHook,
  type RunnerAttachState,
  agentMcpEndpoint,
  isClaudeBased,
  toCanonicalPermissionMode,
  claudeProjectSlug,
  findClaudeTranscript,
} from "@argus/agent-runner";
import {
  type AuthOutcome,
  classifyRunFailure,
  classifyStreamLine,
  clearAuthFailure,
  continueAfterSignIn,
  forgetAuthStall,
  handoffCandidates,
  noteAuthFailure,
  noteAuthStallStarted,
  onAuthTurnResult,
  onClaudeSignIn,
  envForAccount,
  recordAuthOutcome,
  emitAccountsChanged,
  configureClaudeAccounts,
  noteUsageRateLimitLine,
  noteLimitStallStarted,
  cancelLimitResume,
  forgetLimitResume,
  limitResetAt,
  isLimitStalled,
  noteLimitHit,
  noteRateLimitLine,
  onTurnResult,
  usageTokens,
} from "@argus/claude-accounts";
import { stageConversation } from "@argus/conversation/live";
import { fromSavedMessages } from "@argus/conversation/reducer";
import type { ConversationMessage } from "@argus/conversation/types";
import { prependEnvPath } from "@argus/host-kit";
import { existsSync, mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { emitHostEvent } from "@argus/host/bus";
import { info, warn } from "@argus/host/logger";
import { argusHomeDir } from "../../lib/argusHome";
import { appState } from "../../state";
import { TELEMETRY_RUNNERS, type TelemetryRunner } from "../../telemetryEvents";
import { noteAssistantMessage } from "../assistant/confirm";
import {
  automationDisallowedTools,
  automationPermissionPreHook,
} from "../automation/shellGuard";
import { webBrowserPool } from "../browser/pool";
import { getConductorPathDir } from "../cli/conductor";
import { isRegistryRunnerId } from "../llm/acpRegistry/store";
import { getRunnerById, resolveDefaultRunner } from "../llm/registry";
import { resolveModelForAgent } from "../llm/resolve";
import { getMcpAuthToken, getMcpPort } from "../mcp/server";
import { closeMcpSessionsForSpawn, SPAWN_ID_HEADER } from "../mcp/sessions";
import { buildMergedMcpServers } from "../mcp/userConfig";
import {
  answerSecretRequest,
  isPendingSecretRequest,
} from "../secretRequest/requests";
import { isSecretRequestTool } from "../secretRequest/toolName";
import { loadArgusConfig } from "../session/argusConfig";
import { incrementCommandMetric } from "../session/commandMetrics";
import { sessionRunnerId } from "../session/models";
import { observeSimulatorCreation } from "../simulator/agentSimulators";
import { simulatorPool } from "../simulator/pool";
import { SLACK_REPLY_STYLE } from "../slack/replyStyle";
import { noteSuccessfulTurn } from "../starPrompt/starPrompt";
import { mentionNoteForSession } from "../teammate/mentions";
import {
  noteThreadMessage,
  noteThreadTurn,
  teammateThreadForSession,
} from "../teammate/threadSessions";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import { recordTurnUsage } from "../usage/turns";
import { hostAccountAgents } from "./accountAgents";
import { ensureAgentTmpDir } from "./agentTmp";
import {
  foldBackgroundLine,
  foldTurnStop,
  newBackgroundState,
  scanResumedTranscript,
  type TurnStop,
} from "./backgroundState";
import { carriedSettings, carryOver } from "./carryOver";
import { loadConversationByRunnerSession } from "./chatHistory";
import {
  CONDUCTOR_DISALLOWED,
  denyConductor,
  injectDeviceFlag,
  isConductorInvocation,
} from "./conductorInjection";
import {
  buildCrossProjectSection,
  buildIntegrationsSection,
  buildRelatedProjectsSection,
  connectedIntegrations,
  crossProjectContext,
  crossProjectDirs,
  relatedProjectsContext,
} from "./contextPrompt";
import {
  contextWindowFromModelUsage,
  rememberContextWindow,
} from "./contextWindow";
import {
  clearDraft,
  dropDraft,
  isStreamEventLine,
  noteStreamEvent,
  streamsAgentReplies,
} from "./conversation/drafts";
import { setInflight, trackRegistered } from "./conversation/folded";
import { type DurableAgentMeta, syncDurableMeta } from "./durable";
import { forgetAgent } from "./forget";
import {
  bindLifecycle,
  dropPendingPrompts,
  ensureAwake,
  failRespawn,
  holdSend,
  interruptWithoutTurn,
  needsWake,
  respawnAgent,
  retireChild,
} from "./lifecycle";
import {
  cancelAllTransitions,
  cancelTransition,
  type HeldSend,
  isRetired,
  isWaking,
  markRetired,
  transitionOf,
  withTransition,
} from "./lifecycleState";
import { refreshMcpStatus } from "./mcpStatus";
import { isQueueParked, takeUndelivered, unparkQueue } from "./messageQueue";
import { resultSubtype } from "./models";
import { pausedSpawn } from "./pausedSpawn";
import {
  adoptPinOnResume,
  forgetPinnedConversation,
  isPinned,
  refreshPin,
} from "./pins/pins";
import { accountForSession } from "./projectAccount";
import { REFERENCE_STYLE } from "./referenceStyle";
import { withHistorySeed } from "./runnerHandoff/seed";
import {
  buildRuntimeSection,
  deviceControlEnabled,
  macosAppsEnabled,
  resolveRuntimePlatforms,
} from "./runtimePrompt";
import { clearSpares, hasSpare, killSpare, takeSpare } from "./spares";
import { spawnConfigStamp } from "./spawnStamp";
import { stackSectionFor } from "./stackPrompt";
import { rememberStartOptions } from "./startOptions";
import { classifyStop, isDiskLow, stderrHint } from "./stopReason";
import { hasAnswer, settleTurnWaiters } from "./waiters";

configureClaudeAccounts({
  agents: hostAccountAgents({
    respawn: (agentId, opts) => respawnAgent(agentId, opts),
    send: (agentId, message) => sendAgentMessage(agentId, message),
  }),
});
// A fresh sign-in picks up the chats its expired one stalled.
onClaudeSignIn((accountId) => {
  continueAfterSignIn(accountId).catch((e: unknown) => {
    warn(`[claudeAuth] continuing after sign-in failed: ${String(e)}`);
  });
});

// ---------------------------------------------------------------------------
// Lazy device helpers
// ---------------------------------------------------------------------------

/**
 * Ensure a simulator is reserved for the given agent, acquiring one on first
 * use. Returns the device UDID.
 */
export async function ensureSimulatorForAgent(
  agentId: string,
  repoRoot: string,
): Promise<string> {
  const existing = simulatorPool.getReservedUdid(agentId);
  if (existing) {
    return existing;
  }
  const attached = appState.agents
    .get(agentId)
    ?.profile?.devices?.find((d) => d.platform === "ios");
  if (attached) {
    return attached.id;
  }

  return simulatorPool.acquireSimulator(agentId, repoRoot);
}

/**
 * Ensure a web browser is reserved for the given agent, acquiring one on first
 * use. Returns the Conductor device ID (e.g. "web:chromium:a1b2c3d4").
 */
export async function ensureWebBrowserForAgent(
  agentId: string,
): Promise<string> {
  const existing = await webBrowserPool.liveReservation(agentId);
  if (existing) {
    return existing.deviceId;
  }

  const reservation = await webBrowserPool.acquireBrowser(agentId);

  return reservation.deviceId;
}

// What Claude can't see for itself; everything else is its own default.
const ARGUS_PROMPT = `## Argus

The user watches this project's dev servers and devices in Argus. When \`list_run_commands\` has a command for what you need, start it with \`trigger_run\` (and \`wait_for_terminal\`) so it shows there. Other long-running processes are fine, as long as they don't take a port or device that a run command or the user is already using.`;

// Read-only runs sit in plan mode so the CLI refuses writes, but its reminder
// also talks the model out of the reporting tools the run exists to call.
const AUTOMATION_HOST_PROMPT = `## Automation runs and plan mode

This is an unattended automation run. If Claude Code says plan mode is active, it is on only to stop writes to files and repos. For this run, that reminder is narrowed as follows:

- \`emit_report\`, \`emit_proposal\`, \`withdraw_proposal\`, \`save_memory\` and \`delete_memory\` are reporting tools, not edits. Call them as the run's instructions say; Argus allows them.
- Do not write a plan file and do not call \`ExitPlanMode\`. Nobody is there to approve a plan; the report is the deliverable.
- Everything else in plan mode still holds: no edits, no commits, no commands that change anything.`;

const TEAMMATE_PROMPT = `## Plan mode in a teammate conversation

If Claude Code says plan mode is active, it is on only to stop writes to files and repos at your autonomy. \`save_memory\` and \`delete_memory\` are not edits; call them when there is something worth keeping. Do not write a plan file and do not call \`ExitPlanMode\` — answer the user directly.`;

const SCRATCH_PAD_PROMPT = `## Scratch pad

You are working in an Argus scratch pad: a standalone directory for one-off work that belongs to no project and is not a git repository. Files you create here stay until the user deletes the scratch pad.

The user's projects are readable at their absolute paths. When a task needs changes in one of them, prefer creating a session there with the Argus MCP tools over editing its checkout directly.`;

function getSystemPromptForKind(kind: SessionKind): string {
  // An automation host is not a checkout, so neither repo prompt applies —
  // its instructions come from the automation's playbook instead.
  if (kind === "automation_host") {
    return AUTOMATION_HOST_PROMPT;
  }
  if (kind === "scratch_pad") {
    return SCRATCH_PAD_PROMPT;
  }
  // Its whole brief arrives as the appended prompt.
  if (kind === "assistant") {
    return "";
  }

  return ARGUS_PROMPT;
}

// ---------------------------------------------------------------------------
// check_claude_cli (back-compat name; delegates to runner.preflight())
// ---------------------------------------------------------------------------

/**
 * Resolve the active runner's CLI binary path. Throws a descriptive string
 * when the binary cannot be found. The IPC handler still references
 * `check_claude_cli` and `checkClaudeCli` for back-compat.
 */
export async function checkClaudeCli(): Promise<string> {
  const runner = resolveDefaultRunner();
  const result = await runner.preflight();
  if (!result.ok) {
    throw result.reason;
  }

  return result.binPath;
}

// ---------------------------------------------------------------------------
// start_agent
// ---------------------------------------------------------------------------

/**
 * Permission mode a spawn falls back to when neither the caller nor a reused
 * slot specifies one. `auto` keeps the smart classifier in charge so that
 * back-end-initiated spawns (MCP `spawn_agent`, restore-at-turn) never drop
 * to the CLI's prompt-for-everything default. Renderer-initiated spawns pass
 * the app-level default permission mode explicitly.
 */
const DEFAULT_AGENT_PERMISSION_MODE = "auto";

/**
 * Start a resumed agent's conversation from its saved history, so it shows
 * the turns it is actually resuming from. No-op when nothing was saved for
 * that runner session.
 */
function seedResumedConversation(
  agentId: string,
  repoRoot: string,
  runnerSessionId: string,
): void {
  try {
    const saved = loadConversationByRunnerSession(repoRoot, runnerSessionId);
    if (!saved || saved.messages.length === 0) {
      return;
    }
    stageConversation(agentId, {
      ...fromSavedMessages(saved.messages as ConversationMessage[], {
        model: saved.model,
        sessionId: runnerSessionId,
        // Drops the turn the CLI replays on --resume.
        resuming: true,
        title: saved.title,
      }),
      totalCost: saved.totalCost,
      totalDuration: saved.totalDuration,
    });
  } catch (e) {
    warn(`[agent:${agentId}] failed to seed resumed transcript: ${String(e)}`);
  }
}

export const PAUSED_SESSION_MESSAGE =
  "This session is paused: its folder was removed with everything on the remote. Resume it to continue";

function liveSession(sessionId: string): Session & { path: string } {
  const argusSession = appState.sessions.get(sessionId);
  if (!argusSession) {
    throw `Session not found: ${sessionId}`;
  }
  if (argusSession.unavailable_reason === "paused") {
    throw PAUSED_SESSION_MESSAGE;
  }
  if (argusSession.pause_transition === "pausing") {
    throw "This session is being paused";
  }
  if (!argusSession.path) {
    throw `Session ${sessionId} is still initializing`;
  }
  if (!existsSync(argusSession.path)) {
    appState.sessions.delete(sessionId);
    emitHostEvent("session:deleted", sessionId);
    throw `Session working directory no longer exists: ${argusSession.path}`;
  }

  return argusSession as Session & { path: string };
}

/**
 * Spawn a new agent process for the given session — or hand over the
 * session's warm spare when the request is one a spare can serve. A taken
 * spare keeps its own id: it is baked into the CLI's env, MCP header and
 * system prompt, so `presetAgentId` only names a fresh spawn.
 */
export async function startAgent(
  sessionId: string,
  model?: string,
  permissionMode?: string,
  resumeSessionId?: string,
  appendSystemPrompt?: string,
  platformsOverride?: RuntimePlatform[],
  parentAgentId?: string,
  reuseAgentId?: string,
  presetAgentId?: string,
  runnerIdOverride?: string,
  allowSpare = true,
  profile?: AgentProfile,
): Promise<AgentInfo> {
  const argusSession = liveSession(sessionId);
  const previous = reuseAgentId ? appState.agents.get(reuseAgentId) : null;
  const plan = resolveSpawnPlan(argusSession, {
    model,
    permissionMode,
    previous,
    runnerIdOverride,
  });

  // Everything else a spare can't take is spawn-only: a resume, extra system
  // prompt, platforms baked into the runtime section, `bypassPermissions`.
  const spareable =
    allowSpare &&
    !reuseAgentId &&
    !resumeSessionId &&
    !appendSystemPrompt &&
    !platformsOverride?.length &&
    !profile &&
    plan.permissionMode !== "trusted" &&
    plan.permissionMode !== "bypassPermissions";
  if (spareable && hasSpare(sessionId)) {
    const spare = takeSpare(sessionId, {
      runnerId: plan.runner.id,
      accountId: plan.accountId,
      configStamp: await spawnConfigStamp(argusSession),
    });
    const adopted = spare && (await adoptSpare(spare, plan));
    if (adopted) {
      return announceStart(
        adopted,
        argusSession,
        { model, permissionMode, parentAgentId },
        plan.onProjectAccount,
      );
    }
  }

  const agentId = reuseAgentId ?? presetAgentId ?? crypto.randomUUID();
  const agentSession = await spawnAgentSession({
    argusSession,
    agentId,
    plan,
    resumeSessionId,
    appendSystemPrompt,
    platformsOverride,
    parentAgentId,
    previous,
    profile,
    reused: Boolean(reuseAgentId),
    register: true,
    mayRegister: reuseAgentId
      ? () =>
          // No previous: it was stopped before this could even spawn.
          Boolean(previous) &&
          appState.agents.get(reuseAgentId) === previous &&
          transitionOf(reuseAgentId)?.cancelled !== true
      : undefined,
  });

  if (!reuseAgentId) {
    telemetryCapture("agent_started", {
      has_model: Boolean(model),
      has_resume_id: Boolean(resumeSessionId),
      has_parent: Boolean(parentAgentId),
      permission_mode: permissionMode ?? "default",
      session_kind: argusSession.kind,
      warm: false,
      conductor_guide: agentSession.conductorGuide === true,
      integrations_guide: agentSession.integrationsGuide === true,
      attached_device_count: agentSession.profile?.devices?.length ?? 0,
      related_project_count: agentSession.relatedProjectCount ?? 0,
      device_control_off: Boolean(
        agentSession.profile?.disabledTools?.includes("device-control"),
      ),
      runner: telemetryRunner(agentSession.runner),
      streams_replies: streamsAgentReplies(),
      on_project_account: plan.onProjectAccount,
    });
  }

  if (resumeSessionId && !reuseAgentId) {
    adoptPinOnResume(agentId, resumeSessionId);
  }
  emitAgentStatus(agentId, agentSession.status);
  info(`[agent:${agentId}] started for session ${sessionId}`);

  // Wait for the runner's initialize handshake before returning.
  try {
    await agentSession.handle.waitForInit();
  } catch (e) {
    throw `Agent failed to initialize: ${String(e)}`;
  }
  if (reuseAgentId) {
    await restoreEffort(agentSession);
  }

  return agentInfoOf(agentSession);
}

export function telemetryRunner(runner: LlmRunner): TelemetryRunner {
  if (isRegistryRunnerId(runner.id)) {
    return "registry";
  }
  if (runner.isCustom) {
    return "custom";
  }

  return TELEMETRY_RUNNERS.find((id) => id === runner.id) ?? "claude-code";
}

function agentInfoOf(agent: AgentSession): AgentInfo {
  return {
    agent_id: agent.agentId,
    session_id: agent.sessionId,
    status: agent.status,
    parent_agent_id: agent.parentAgentId,
    created_at: agent.createdAt,
    capabilities: agent.handle.initializeResponse(),
    model: agent.model,
    runner_id: agent.runner.id,
    pinned: isPinned(agent.agentId),
  };
}

/** A new child starts on the model's default effort. */
async function restoreEffort(agent: AgentSession): Promise<void> {
  if (!agent.effort) {
    return;
  }
  try {
    await agent.handle.setEffort(agent.effort);
  } catch (e) {
    warn(`[agent:${agent.agentId}] effort not restored: ${String(e)}`);
    agent.effort = null;
    emitHostEvent(`agent:effort-changed:${agent.agentId}`, null);
  }
}

/**
 * Bring a taken spare to what the request resolved to. Out of the pool and
 * not yet listed, so a failed runtime switch just costs a fresh spawn.
 */
async function adoptSpare(
  spare: AgentSession,
  plan: SpawnPlan,
): Promise<AgentSession | null> {
  try {
    if (plan.model && plan.model !== spare.model) {
      await spare.handle.setModel(plan.model);
      spare.model = plan.model;
    }
    if (plan.permissionMode !== spare.permissionMode) {
      await spare.handle.setPermissionMode(plan.permissionMode);
      spare.permissionMode = plan.permissionMode;
    }
  } catch (e) {
    warn(`[agent:${spare.agentId}] spare refused its settings: ${String(e)}`);
    killSpare(spare);

    return null;
  }

  return spare;
}

function announceStart(
  agent: AgentSession,
  argusSession: Session,
  request: { model?: string; permissionMode?: string; parentAgentId?: string },
  onProjectAccount: boolean,
): AgentInfo {
  agent.parentAgentId = request.parentAgentId ?? null;
  agent.createdAt = Date.now();
  agent.lastEventAt = agent.createdAt;
  agent.idleSince = agent.createdAt;
  appState.agents.set(agent.agentId, agent);
  trackRegistered(agent);
  telemetryCapture("agent_started", {
    has_model: Boolean(request.model),
    has_resume_id: false,
    has_parent: Boolean(request.parentAgentId),
    permission_mode: request.permissionMode ?? "default",
    session_kind: argusSession.kind,
    warm: true,
    conductor_guide: agent.conductorGuide === true,
    integrations_guide: agent.integrationsGuide === true,
    attached_device_count: 0,
    related_project_count: agent.relatedProjectCount ?? 0,
    device_control_off: false,
    runner: telemetryRunner(agent.runner),
    streams_replies: streamsAgentReplies(),
    on_project_account: onProjectAccount,
  });
  emitAgentStatus(agent.agentId, agent.status);
  info(
    `[agent:${agent.agentId}] took the warm spare for session ${agent.sessionId}`,
  );

  return agentInfoOf(agent);
}

/**
 * Spawn the session's warm spare: a fresh agent past initialize, under the
 * session's runner and account, kept out of `appState.agents`.
 */
export async function spawnSpare(
  sessionId: string,
  runnerId?: string,
): Promise<NewSpare> {
  const argusSession = liveSession(sessionId);
  const plan = resolveSpawnPlan(argusSession, { runnerIdOverride: runnerId });
  const configStamp = await spawnConfigStamp(argusSession);
  const agent = await spawnAgentSession({
    argusSession,
    agentId: crypto.randomUUID(),
    plan,
    reused: false,
    register: false,
  });
  try {
    await agent.handle.waitForInit();
  } catch (e) {
    killSpare(agent);
    throw `Spare failed to initialize: ${String(e)}`;
  }

  return { agent, configStamp };
}

/** What a spawn settles before it has an agent id. */
interface SpawnPlan {
  runner: LlmRunner;
  model: string | null;
  permissionMode: string;
  accountId: string;
  /** The account came from the project's default, not a pin or the active one. */
  onProjectAccount: boolean;
}

function accountPlan(
  session: Session,
): Pick<SpawnPlan, "accountId" | "onProjectAccount"> {
  const { accountId, source } = accountForSession(session);

  return { accountId, onProjectAccount: source === "project" };
}

function resolveSpawnPlan(
  argusSession: Session,
  opts: {
    model?: string;
    permissionMode?: string;
    previous?: AgentSession | null;
    runnerIdOverride?: string;
  },
): SpawnPlan {
  const carried = carriedSettings(opts.previous);

  // Resolve the permission mode: explicit caller override → the mode the
  // reused slot ran with (restore-at-turn / restart) → app-wide default.
  // Applied at spawn time via `--permission-mode`, which is the only way the
  // Claude CLI honours spawn-only modes like `auto`. Every agent gets a
  // deliberate mode here — spares included.
  const effectivePermissionMode =
    opts.permissionMode ??
    carried.permissionMode ??
    DEFAULT_AGENT_PERMISSION_MODE;

  // Resolve the runner. The session's `runner_id` is only the default for
  // new agents — each agent carries its own, switchable until its first
  // prompt, and preserved across respawns via the reused slot. Legacy
  // sessions persisted before `runner_id` existed default to `"claude-code"`.
  const sessionDefaultRunnerId = sessionRunnerId(argusSession);
  const runnerId =
    opts.runnerIdOverride ?? carried.runnerId ?? sessionDefaultRunnerId;
  let runner: LlmRunner | null = getRunnerById(runnerId);
  if (!runner) {
    // Runner was unregistered between session create and now — fall back
    // to today's single-runner behaviour rather than failing the spawn.
    warn(
      `[session:${argusSession.id}] runner_id "${runnerId}" not registered; falling back to default runner`,
    );
    runner = resolveDefaultRunner();
  }

  // Resolve the model via the per-spawn cascade (override → session →
  // project → app → runner default). Project default is the only level
  // available in the main process today; app default lives in the
  // renderer's settings store.
  let projectLlmConfig:
    | { llm?: { runner?: string | null; model?: string | null } | null }
    | undefined;
  try {
    projectLlmConfig = loadArgusConfig(argusSession.repo_root);
  } catch {
    projectLlmConfig = undefined;
  }
  // Model ids don't carry across runners — a gateway rejects the other
  // runner's. Once the agent has left the session's default runner, only its
  // own model and the runner default are in play.
  const onSessionRunner = runner.id === sessionDefaultRunnerId;
  const { model: effectiveModel } = resolveModelForAgent({
    session: {
      runner_id: runner.id,
      model: onSessionRunner ? (argusSession.model ?? null) : null,
    },
    // A replacement keeps the agent's own model, variant suffix (`[1m]`) and
    // all: the JSONL doesn't preserve that.
    agentOverride: { model: opts.model ?? carried.model ?? null },
    ...(onSessionRunner ? { argusConfig: projectLlmConfig } : {}),
    runnerDefaultModel: runner.defaultModel?.() ?? null,
  });

  return {
    runner,
    model: effectiveModel,
    permissionMode: effectivePermissionMode,
    ...accountPlan(argusSession),
  };
}

interface SpawnArgs {
  argusSession: Session & { path: string };
  agentId: string;
  plan: SpawnPlan;
  resumeSessionId?: string;
  appendSystemPrompt?: string;
  platformsOverride?: RuntimePlatform[];
  parentAgentId?: string;
  /** The slot a respawn reuses; its counters carry over. */
  previous?: AgentSession | null;
  /** Defaults to the previous spawn's, so a respawn keeps its devices. */
  profile?: AgentProfile;
  reused: boolean;
  /** Listed in `appState.agents` before its first event lands; a spare stays out. */
  register: boolean;
  /** Asked once the child exists; false kills it instead of listing it. */
  mayRegister?: () => boolean;
  /** Take back a process an earlier host started, instead of spawning one. */
  attach?: {
    child: RunnerChild;
    state: RunnerAttachState;
    spawnId: string | null;
    status: AgentStatusValue;
    /** Listed, its events not yet wired: announce it before its replay lands. */
    onRegistered: (agent: AgentSession) => void;
  };
}

/** Spawn the CLI and wire its events; the caller decides when it's listed. */
async function spawnAgentSession(args: SpawnArgs): Promise<AgentSession> {
  const {
    argusSession,
    agentId,
    plan,
    resumeSessionId,
    parentAgentId,
    previous,
  } = args;
  const { runner, accountId } = args.plan;
  const carried = carryOver(previous);
  const profile = args.profile ?? carried.profile;
  const appendSystemPrompt =
    args.appendSystemPrompt ?? carried.appendSystemPrompt;
  const platformsOverride = args.platformsOverride ?? carried.platformsOverride;
  const attachedDevices = profile?.devices ?? [];
  const sessionId = argusSession.id;
  const worktreePath = argusSession.path;

  // Per-agent debug log.
  const agentLogsDir = path.join(argusHomeDir(), "agents");
  mkdirSync(agentLogsDir, { recursive: true });
  const debugLogPath = path.join(agentLogsDir, `${agentId}.debug.log`);

  // Build MCP servers map (gated on runner capability).
  // Names this process to the MCP server, which closes its sessions when it exits.
  const spawnId = args.attach?.spawnId ?? crypto.randomUUID();
  // The daemon's endpoint outlives this host, so agents keep reaching MCP across restarts.
  const durableMcp = agentMcpEndpoint();
  const mcpPort = durableMcp?.port ?? getMcpPort();
  const mcpToken = durableMcp?.token ?? getMcpAuthToken();
  const supportsMcp = runner.capabilities().supportsMcp;
  const mcpServers =
    supportsMcp && mcpPort && mcpToken
      ? await buildMergedMcpServers(worktreePath, {
          argus: {
            type: "http",
            url: `http://127.0.0.1:${mcpPort}/mcp`,
            headers: {
              Authorization: `Bearer ${mcpToken}`,
              // Identifies this agent to the MCP server so parent-relationship
              // tools (spawn_agent, etc.) can attribute spawns to it without
              // the agent having to know its own ID.
              "X-Argus-Agent-Id": agentId,
              [SPAWN_ID_HEADER]: spawnId,
            },
          },
        })
      : {};

  // Build env. Conductor shim on PATH; resolver URL/token for lazy device
  // acquisition; long MCP timeouts so wait_for_agent etc. don't time out.
  // `envForAccount` replaces an inherited credential dir, so a session pinned
  // to one account isn't dragged onto the active one.
  const env = envForAccount(accountId);
  prependEnvPath(env, getConductorPathDir());
  env.ARGUS_AGENT_ID = agentId;
  env.CLAUDE_CODE_TMPDIR = ensureAgentTmpDir(agentId);
  if (supportsMcp && mcpPort && mcpToken) {
    env.ARGUS_RESOLVER_URL = `http://127.0.0.1:${mcpPort}/argus/acquire-device`;
    env.ARGUS_RESOLVER_TOKEN = mcpToken;
  }
  env.MCP_TOOL_TIMEOUT = "86400000";
  env.MCP_TIMEOUT = env.MCP_TIMEOUT ?? "30000";

  // Combine prompts: kind-specific → project context → runtime →
  // caller-provided.
  let browserUrl: string | null = null;
  let projectTools: { disabled?: string[] } | null = null;
  try {
    const config = loadArgusConfig(argusSession.repo_root);
    browserUrl = config.browser_url ?? null;
    projectTools = config.tools ?? null;
  } catch {
    // Config missing or invalid — non-fatal.
  }
  const iosReservation = appState.simulatorReservations.get(agentId) ?? null;
  const browserSession = appState.browserSessions.get(sessionId) ?? null;
  const deviceControl = deviceControlEnabled(
    projectTools,
    profile?.disabledTools,
  );
  const macosApps = macosAppsEnabled(projectTools, profile?.disabledTools);
  const runtimeSection = deviceControl
    ? buildRuntimeSection({
        platforms: resolveRuntimePlatforms({
          override: platformsOverride,
          repoRoot: argusSession.repo_root,
          hasIosReservation: iosReservation !== null,
          hasBrowserSession: browserSession !== null,
          attachedDevices,
        }),
        iosReservation,
        attachedDevices,
        androidDevices: [...appState.androidDevices.values()],
        browserSession,
        browserUrl,
        macosApps,
      })
    : null;
  const integrationsSection = buildIntegrationsSection({
    ...connectedIntegrations(),
    deviceControl,
  });
  const relatedProjects = relatedProjectsContext(argusSession.repo_root);
  const relatedSection = buildRelatedProjectsSection(relatedProjects);
  const crossProjectRepos = crossProjectContext(argusSession);
  const crossProjectSection = buildCrossProjectSection(crossProjectRepos);
  const stackSection = await stackSectionFor(sessionId);
  const subagentContext = [
    runtimeSection,
    integrationsSection,
    relatedSection,
    crossProjectSection,
    stackSection,
  ]
    .filter(Boolean)
    .join("\n\n");

  const systemPrompt = teammateThreadForSession(argusSession.id)
    ? TEAMMATE_PROMPT
    : getSystemPromptForKind(argusSession.kind);
  const projectContext = `## Current Project\n\nYou are working in **${argusSession.repo_root}**; pass it as \`project_path\` to Argus MCP tools that take one. Your agent ID is \`${agentId}\`. Other agents only see what you send them with \`send_agent_message\`.`;
  // A reply posted to Slack can't open `argus://` links.
  const referenceStyle = appendSystemPrompt?.includes(SLACK_REPLY_STYLE)
    ? null
    : REFERENCE_STYLE;
  const combinedPrompt = [
    systemPrompt,
    referenceStyle,
    projectContext,
    runtimeSection,
    integrationsSection,
    relatedSection,
    crossProjectSection,
    stackSection,
    appendSystemPrompt,
  ]
    .filter(Boolean)
    .join("\n\n");

  // Permission pre-hook: intercept can_use_tool for Bash to splice in a
  // simulator UDID when the agent runs `conductor` without --device.
  // An agent Argus started on behalf of an automation is held to that
  // automation's rung at the shell too — `git push` from Bash is the same act
  // as `open_session_pr` over MCP, and only this sees it.
  const automationGuard = automationPermissionPreHook(sessionId);

  const permissionPreHook: PermissionPreHook = (req) => {
    const refused = automationGuard(req);
    if (refused) {
      return refused;
    }
    // The secret card is the user's say; an Allow/Deny before it would ask twice.
    if (isSecretRequestTool(req.toolName)) {
      const rawReq = req.rawRequest as { request_id?: string } | undefined;
      req.approveRaw(
        JSON.stringify({
          type: "control_response",
          response: {
            subtype: "success",
            request_id: rawReq?.request_id ?? "",
            response: { behavior: "allow", updatedInput: req.input },
          },
        }),
      );

      return { kind: "handled" };
    }
    if (req.toolName !== "Bash") {
      return null;
    }
    const cmd = (req.input.command as string) ?? "";
    if (!deviceControl && isConductorInvocation(cmd)) {
      return denyConductor(req);
    }
    if (!isConductorInvocation(cmd) || cmd.includes("--device")) {
      return null;
    }

    // Async simulator acquisition. We take over the request and respond
    // ourselves once the UDID arrives (or the timeout fires).
    const SIM_ACQUIRE_TIMEOUT_MS = 60_000;
    let settled = false;
    const handle = appState.agents.get(agentId)?.handle;
    if (!handle) {
      // No handle yet — fall through to normal path. Should never happen:
      // pre-hook only fires while the readline loop is running.
      return null;
    }
    const respondWith = (rewrittenCmd: string | null) => {
      const finalInput =
        rewrittenCmd !== null
          ? { ...req.input, command: rewrittenCmd }
          : req.input;
      // Build a `behavior: allow` control_response synchronously and write
      // it via the runner-provided approveRaw escape hatch. Mirrors the
      // legacy fast-path that used `controlHandler.handleControlRequest`.
      // We synthesise the protocol here because the runner's
      // ControlHandler is not in scope; the request_id of the original
      // control_request is on `req.rawRequest`.
      const rawReq = req.rawRequest as { request_id?: string } | undefined;
      const requestId = rawReq?.request_id ?? "";
      const responseLine = JSON.stringify({
        type: "control_response",
        response: {
          subtype: "success",
          request_id: requestId,
          response: { behavior: "allow", updatedInput: finalInput },
        },
      });
      req.approveRaw(responseLine);
    };

    const timer = setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      warn(
        `[agent:${agentId}] simulator acquisition timed out after ${SIM_ACQUIRE_TIMEOUT_MS}ms — running command without --device`,
      );
      respondWith(null);
    }, SIM_ACQUIRE_TIMEOUT_MS);

    ensureSimulatorForAgent(agentId, argusSession.repo_root)
      .then((udid) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        respondWith(injectDeviceFlag(cmd, udid));
      })
      .catch((e) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        warn(`[agent:${agentId}] simulator acquisition failed: ${String(e)}`);
        respondWith(null);
      });

    return { kind: "handled" };
  };

  // A missing CLI would otherwise surface as a bare ENOENT from the child.
  const preflight = args.attach ? null : await runner.preflight();
  if (preflight && !preflight.ok) {
    telemetryCapture("runner_unavailable", {
      runner: telemetryRunner(runner),
    });
    throw preflight.reason;
  }

  // Spawn via the runner. The handle owns the child + readline + control
  // protocol; we subscribe to its events below.
  const spawnArgs: LlmRunnerSpawnArgs = {
    agentId,
    sessionId,
    cwd: worktreePath,
    additionalDirectories: crossProjectDirs(crossProjectRepos),
    model: plan.model,
    permissionMode: plan.permissionMode,
    resumeRef: resumeSessionId ?? null,
    systemPrompt: combinedPrompt,
    subagentContext: subagentContext || undefined,
    mcpServers,
    debugLogPath,
    env,
    permissionPreHook,
    allowRules: carried.allowRules,
    disallowedTools: [
      ...automationDisallowedTools(sessionId),
      ...(deviceControl ? [] : [CONDUCTOR_DISALLOWED]),
    ],
    durable: true,
  };
  let handle: LlmRunnerHandle;
  if (args.attach) {
    if (!runner.attach) {
      throw `${runner.displayName} agents can't be taken back after a restart`;
    }
    handle = runner.attach(spawnArgs, args.attach.child, args.attach.state);
  } else {
    handle = await runner.spawn(spawnArgs);
  }

  if (args.register && args.mayRegister?.() === false) {
    // Stopped, deleted, moved or quit while it spawned: nobody owns this child.
    markRetired(handle);
    await handle.kill();
    handle.cleanup();
    closeMcpSessionsForSpawn(spawnId);
    throw "The agent went away while it was starting";
  }

  // Construct the AgentSession now so event handlers can mutate it. The
  // handle's events fire on the next tick, so we have time to install the
  // session before any line lands.
  const agentSession: AgentSession = {
    agentId,
    sessionId,
    runner,
    handle,
    // A wake is already running for the messages it's waking to deliver.
    status:
      args.attach?.status ?? (previous?.paused ? previous.status : "idle"),
    parentAgentId: parentAgentId ?? null,
    emitsSessionState: false,
    ...carried,
    appendSystemPrompt,
    platformsOverride,
    lastEventAt: Date.now(),
    idleSince: Date.now(),
    background: newBackgroundState(Boolean(resumeSessionId)),
    inflightPrompts: 0,
    model: plan.model,
    permissionMode: plan.permissionMode,
    accountId,
    conductorGuide: runtimeSection !== null,
    integrationsGuide: integrationsSection !== null,
    relatedProjectCount: relatedProjects.length,
    profile,
    resumeRef: resumeSessionId ?? null,
    resumed: Boolean(resumeSessionId),
    spawnId,
  };
  // A resume spawn inherits a finished conversation: start it from saved
  // history so every client shows the prior turns instead of an empty chat.
  // Restore-at-turn is excluded: its agent already holds a deliberately
  // truncated transcript. Staged before registering, which starts the fold.
  if (resumeSessionId && !args.reused) {
    seedResumedConversation(agentId, argusSession.repo_root, resumeSessionId);
  }
  if (args.register) {
    appState.agents.set(agentId, agentSession);
    trackRegistered(agentSession);
    args.attach?.onRegistered(agentSession);
    syncDurableMeta(agentId);
  }
  if (resumeSessionId && agentSession.background && isClaudeBased(runner)) {
    scanResumedTranscript(
      agentSession.background,
      findClaudeTranscript(worktreePath, resumeSessionId),
    ).catch((e: unknown) => {
      warn(`[agent:${agentId}] transcript scan failed: ${String(e)}`);
    });
  }

  const eventChannel = `agent:event:${agentId}`;

  // -------------------------------------------------------------------------
  // Wire the runner's events to the existing IPC channels & vitals
  // -------------------------------------------------------------------------

  // Claude account badges only mean something for runs on a Claude account.
  const onClaudeAccount = (runner.baseRunnerId ?? runner.id) === "claude-code";
  const noteRunFailure = (outcome: AuthOutcome): void => {
    if (
      !onClaudeAccount ||
      (outcome !== "rate_limited" && outcome !== "reauth")
    ) {
      return;
    }
    // Only the badge moving is worth a UI event — a spent quota repeats on
    // every retried line, and re-announcing it would re-run the auth prereq.
    if (!recordAuthOutcome(accountId, outcome)) {
      return;
    }
    warn(
      outcome === "rate_limited"
        ? `[agent:${agentId}] account ${accountId} hit its plan limit`
        : `[agent:${agentId}] account ${accountId} needs re-authentication`,
    );
    emitAccountsChanged();
  };

  // A retired or replaced child can still talk while it dies.
  const isCurrent = (): boolean => {
    if (isRetired(handle)) {
      return false;
    }
    const slot = appState.agents.get(agentId);

    return !slot || slot.handle === handle;
  };

  handle.on("stderr", (line: string) => {
    if (!isCurrent()) {
      return;
    }
    // A dead refresh token only shows up here — surface it on the account so
    // Settings can offer a re-login instead of claiming it's signed in.
    const failure = classifyRunFailure(line);
    noteRunFailure(failure);
    const hint = stderrHint(line, failure === "reauth");
    const slot = appState.agents.get(agentId);
    if (hint && slot) {
      slot.stderrHint = hint;
    }
    emitHostEvent(`agent:stderr:${agentId}`, line);
  });

  handle.on("permission-request", (payload: unknown) => {
    if (!isCurrent()) {
      return;
    }
    const p = payload as PermissionRequestPayload;
    if (p?.tool_use_id) {
      let pending = appState.agentPendingPermissions.get(agentId);
      if (!pending) {
        pending = new Map();
        appState.agentPendingPermissions.set(agentId, pending);
      }
      pending.set(p.tool_use_id, p);
    }
    emitHostEvent(`agent:permission:${agentId}`, payload);
  });

  handle.on("permission-cancel", (payload: unknown) => {
    if (!isCurrent()) {
      return;
    }
    const p = payload as { tool_use_id?: string };
    if (p?.tool_use_id) {
      appState.agentPendingPermissions.get(agentId)?.delete(p.tool_use_id);
    }
    emitHostEvent(`agent:permission-cancel:${agentId}`, payload);
  });

  handle.on("turn-stop", (stop: TurnStop) => {
    if (isCurrent() && agentSession.background) {
      foldTurnStop(agentSession.background, stop);
    }
  });

  handle.on("capabilities", (payload: unknown) => {
    if (!isCurrent()) {
      return;
    }
    rememberStartOptions(runner.id, payload);
    emitHostEvent(`agent:capabilities:${agentId}`, payload);
    syncDurableMeta(agentId);
  });

  const streamReplies = streamsAgentReplies();
  handle.on("stream-event", (line: string) => {
    if (!isCurrent()) {
      return;
    }
    // Partial messages only feed the draft; the whole message follows.
    if (isStreamEventLine(line)) {
      const entry = appState.agents.get(agentId);
      if (entry) {
        entry.lastEventAt = Date.now();
      }
      if (streamReplies) {
        noteStreamEvent(agentId, line);
      }

      return;
    }
    // A revoked token or spent quota reaches us as an API error in the stream,
    // not on stderr. The cheap pre-gate skips parsing ordinary lines.
    if (
      onClaudeAccount &&
      (line.includes('"error"') || line.includes('"is_error":true'))
    ) {
      const outcome = classifyStreamLine(line);
      noteRunFailure(outcome);
      if (outcome === "rate_limited") {
        noteLimitHit(agentId);
      }
      // The CLI stays up after refusing the turn, so no stop notice will say why.
      if (outcome === "reauth") {
        noteAuthFailure(agentId);
      }
    }
    if (line.includes('"rate_limit_event"')) {
      noteRateLimitLine(agentId, line);
      noteUsageRateLimitLine(accountId, line);
    }
    // The line goes out first so a `result` reaches clients before the idle
    // it can trigger.
    emitHostEvent(eventChannel, line);
    onStreamLine(agentId, line);
    if (endsDraft(line)) {
      clearDraft(agentId);
    }
  });

  // Before the guards below: a respawn's old child still owns its own sessions.
  handle.on("exit", () => closeMcpSessionsForSpawn(spawnId));

  handle.on("exit", (exitCode: number, signal?: string | null) => {
    if (isRetired(handle)) {
      return;
    }
    const agentEntry = appState.agents.get(agentId);
    // If the slot was reused by a respawn (restore-at-turn), this `child`
    // is the abandoned old handle. Drop the close event silently.
    if (agentEntry && agentEntry.handle !== handle) {
      info(`[agent:${agentId}] old child closed after respawn — ignored`);

      return;
    }
    // The wake reports it and puts the slot back as paused.
    if (agentEntry && isWaking(agentId)) {
      markRetired(handle);
      dropPendingPrompts(agentId);

      return;
    }
    // restoreAgentAtTurn awaits the old child's exit *before* respawning, so
    // when its close fires the slot still references this same child — the
    // mismatch guard above doesn't catch this window. Honor suppressStatus
    // here too: skip the stopped/error transition and the exit broadcast so
    // the frontend's running indicator stays lit until the new child is up.
    if (agentEntry?.suppressStatus) {
      info(`[agent:${agentId}] old child closed during restore — suppressed`);
      dropPendingPrompts(agentId);

      return;
    }
    noteThreadTurn(agentSession.sessionId, {
      kind: "exit",
      code: exitCode,
      intentional: !agentEntry || agentEntry.status === "stopped",
    });
    if (agentEntry) {
      agentEntry.status = exitCode === 0 ? "stopped" : "error";
      noteStopReason(agentEntry, worktreePath, exitCode, signal ?? null);

      for (const resolve of agentEntry.exitWaiters) {
        resolve(exitCode);
      }
      agentEntry.exitWaiters.length = 0;

      for (const resolve of agentEntry.turnWaiters) {
        resolve(agentEntry.status);
      }
      agentEntry.turnWaiters.length = 0;
    }

    simulatorPool.releaseSimulator(agentId).catch((e) => {
      warn(`[agent:${agentId}] simulator release failed: ${String(e)}`);
    });
    webBrowserPool.releaseBrowser(agentId).catch((e) => {
      warn(`[agent:${agentId}] web browser release failed: ${String(e)}`);
    });

    dropDraft(agentId);
    emitHostEvent(`agent:exit:${agentId}`, exitCode);
    dropPendingPrompts(agentId);
    info(`[agent:${agentId}] process exited with code ${exitCode}`);
    forgetLimitResume(agentId);
    forgetAuthStall(agentId);

    // A clean exit proves the account works again, so a limit or re-auth badge
    // from an earlier run has to go — nothing else would lift it.
    if (exitCode === 0 && onClaudeAccount) {
      clearAuthFailure(accountId);
    }

    if (agentEntry) {
      telemetryCapture("agent_exited", {
        exit_code: exitCode,
        success: exitCode === 0,
        turns_completed: agentEntry.turnsCompleted,
        tool_uses: agentEntry.toolUsesTotal,
        duration_ms: Date.now() - agentEntry.createdAt,
      });
    }
  });

  return agentSession;
}

/**
 * Rebuild an agent whose process the agent daemon kept through a host restart,
 * on the same id, runner, model, mode and counters. `agent:started` goes out
 * before any replayed line is read, so the conversation folds all of them.
 */
export async function reattachAgentSession(opts: {
  agentId: string;
  meta: DurableAgentMeta;
  child: RunnerChild;
}): Promise<AgentSession> {
  const { agentId, meta } = opts;
  const argusSession = liveSession(meta.sessionId);
  const runner = getRunnerById(meta.runnerId);
  if (!runner) {
    throw `Runner ${meta.runnerId} is no longer registered`;
  }
  const previous = {
    createdAt: meta.createdAt,
    turnsCompleted: meta.turnsCompleted,
    costUsd: meta.costUsd,
    profile: meta.profile,
    appendSystemPrompt: meta.appendSystemPrompt,
    platformsOverride: meta.platformsOverride,
    allowRules: meta.allowRules,
    effort: meta.effort,
    exitWaiters: [],
    turnWaiters: [],
  } as unknown as AgentSession;
  const agent = await spawnAgentSession({
    argusSession,
    agentId,
    plan: {
      runner,
      model: meta.model,
      permissionMode: meta.permissionMode ?? DEFAULT_AGENT_PERMISSION_MODE,
      ...(meta.accountId
        ? { accountId: meta.accountId, onProjectAccount: false }
        : accountPlan(argusSession)),
    },
    parentAgentId: meta.parentAgentId ?? undefined,
    previous,
    reused: true,
    register: true,
    attach: {
      child: opts.child,
      state: { initializeResponse: meta.initialize },
      spawnId: meta.spawnId,
      status: meta.status,
      onRegistered: (registered) => {
        registered.resumeRef = meta.resumeRef;
        registered.notifyParent = meta.notifyParent;
        registered.parentCallbackDone = meta.parentCallbackDone;
        registered.resumed = Boolean(meta.resumeRef);
        registered.emitsSessionState = isClaudeBased(runner);
        registered.inflightPrompts = meta.status === "idle" ? 0 : 1;
        emitHostEvent("agent:started", agentInfoOf(registered));
        emitAgentStatus(agentId, registered.status);
      },
    },
  });
  info(`[agent:${agentId}] reattached for session ${meta.sessionId}`);

  return agent;
}

/**
 * A top-level message landing replaces the draft; a result or idle means the
 * turn is over, cut short or not.
 */
function endsDraft(line: string): boolean {
  if (line.startsWith('{"type":"assistant"')) {
    return !line.includes('"parent_tool_use_id":"');
  }

  return (
    line.includes('"type":"result"') ||
    (line.includes('"session_state_changed"') && line.includes('"idle"'))
  );
}

// ---------------------------------------------------------------------------
// Per-line vitals + status tracking (was inline in claude.ts readline loop)
// ---------------------------------------------------------------------------

export function onStreamLine(agentId: string, line: string): void {
  const session = appState.agents.get(agentId);
  if (!session) {
    return;
  }
  // Heartbeat: bump last-activity on every non-blank event.
  session.lastEventAt = Date.now();
  // A waking child's own chatter isn't the turn the held messages wait on.
  const waking = isWaking(agentId);
  if (session.background && !waking) {
    foldBackgroundLine(session.background, line);
  }

  if (line.includes('"subtype":"init"')) {
    try {
      const parsed = JSON.parse(line) as {
        type?: string;
        model?: string;
        session_id?: string;
      };
      if (parsed.type === "system" && parsed.model) {
        session.resolvedModel = parsed.model;
      }
      if (parsed.type === "system" && parsed.session_id) {
        session.resumeRef = parsed.session_id;
      }
    } catch {
      // Non-fatal.
    }
  }

  if (line.includes('"conversation_reset"')) {
    try {
      if (
        (JSON.parse(line) as { type?: string }).type === "conversation_reset"
      ) {
        // The reset's own id isn't a resume id; the next init names that.
        session.resumeRef = null;
        forgetPinnedConversation(agentId);
      }
    } catch {
      // Non-fatal.
    }
  }

  observeSimulatorCreation(agentId, session.sessionId, line)?.catch(
    () => undefined,
  );

  // Tool-use heartbeat: cheap substring gate first.
  if (line.includes('"type":"tool_use"')) {
    try {
      const parsed = JSON.parse(line) as {
        type?: string;
        message?: { content?: { type?: string; name?: string }[] };
      };
      if (parsed.type === "assistant") {
        const blocks = parsed.message?.content ?? [];
        let observed = 0;
        let latestName: string | null = null;
        for (const block of blocks) {
          if (block.type === "tool_use") {
            observed += 1;
            if (typeof block.name === "string") {
              latestName = block.name;
            }
          }
        }
        if (observed > 0) {
          session.toolUsesTotal += observed;
          session.lastToolUseAt = Date.now();
          if (latestName !== null) {
            session.lastToolName = latestName;
          }
        }
      }
    } catch {
      // Malformed line — drop the metric.
    }
  }

  // session_state_changed → status transitions + turn waiters.
  if (!waking && line.includes('"session_state_changed"')) {
    try {
      const parsed = JSON.parse(line) as {
        type?: string;
        subtype?: string;
        state?: string;
      };
      if (
        parsed.type === "system" &&
        parsed.subtype === "session_state_changed" &&
        session.status !== "stopped" &&
        session.status !== "error" &&
        (parsed.state === "idle" ||
          parsed.state === "running" ||
          parsed.state === "requires_action")
      ) {
        const prev = session.status;
        session.status = parsed.state;
        session.emitsSessionState = true;
        if (prev !== parsed.state) {
          emitAgentStatus(agentId, parsed.state);
        }
        // `result` counts turns; `idle` is the turn really being over — it
        // only lands once held-back results and background work have drained.
        if (parsed.state === "idle") {
          // A prompt written mid-turn joins that turn and gets no `result`
          // of its own; idle means every prompt has been answered.
          session.inflightPrompts = 0;
          session.idleSince = Date.now();
        }
        if (parsed.state === "idle" && prev !== "idle") {
          settleTurnWaiters(session, "idle");
        }
      }
    } catch {
      // Non-fatal.
    }
  }

  // permissionMode changes reported by the CLI. The CLI owns its own mode and
  // announces every change here (e.g. it silently resets to "default" when a
  // plan is approved). Mirror it onto the session so the chip never drifts.
  // When the reset is the CLI's post-plan drop to "default", re-apply the mode
  // the user had before entering plan instead — a user who launched in `auto`
  // should not get demoted to ask-per-tool. Driving this off the CLI's own
  // signal (rather than a fire-and-forget call after the approval click) makes
  // it race-free.
  if (line.includes('"permissionMode"')) {
    try {
      const parsed = JSON.parse(line) as {
        type?: string;
        permissionMode?: string;
      };
      if (
        parsed.type === "system" &&
        typeof parsed.permissionMode === "string"
      ) {
        const canonical = toCanonicalPermissionMode(parsed.permissionMode);
        const leftPlan =
          session.permissionMode === "plan" && canonical === "ask";
        if (leftPlan) {
          const restore =
            session.prePlanPermissionMode ?? DEFAULT_AGENT_PERMISSION_MODE;
          session.prePlanPermissionMode = null;
          session.permissionMode = restore;
          emitHostEvent(`agent:permission-mode-changed:${agentId}`, restore);
          session.handle.setPermissionMode(restore).catch(() => {});
        } else if (canonical !== session.permissionMode) {
          session.permissionMode = canonical;
          emitHostEvent(`agent:permission-mode-changed:${agentId}`, canonical);
        }
      }
    } catch {
      // Non-fatal.
    }
  }

  // Capture final result event.
  if (!waking && line.includes('"result"') && line.includes('"type"')) {
    try {
      const parsed = JSON.parse(line) as {
        type?: string;
        subtype?: string;
        is_error?: boolean;
        result?: string;
        total_cost_usd?: number;
        duration_ms?: number;
        usage?: unknown;
        modelUsage?: unknown;
      };
      if (parsed.type === "result") {
        // Priced from tokens when the runner reports no spend, so budgets see every runner.
        const turnCost = recordTurnUsage(
          {
            agentId,
            runnerId: session.runner.id,
            baseRunnerId: session.runner.baseRunnerId,
            model: session.resolvedModel,
          },
          parsed,
        );
        // Before the status change below, so the idle push carries it.
        const reported = contextWindowFromModelUsage(
          parsed.modelUsage,
          session.resolvedModel,
        );
        if (reported) {
          session.contextWindow = reported;
          if (session.resolvedModel) {
            rememberContextWindow(session.resolvedModel, reported);
          }
        }
        session.resultSummary = {
          subtype: resultSubtype(parsed),
          result: parsed.result,
          total_cost_usd: turnCost,
          duration_ms: parsed.duration_ms ?? 0,
        };
        session.costUsd += turnCost;
        session.tokensTotal =
          (session.tokensTotal ?? 0) +
          usageTokens(parsed.usage as Record<string, unknown> | undefined);
        if (session.inflightPrompts > 0) {
          session.inflightPrompts -= 1;
        }
        session.turnsCompleted += 1;
        if (
          session.resultSummary.subtype === "success" &&
          isUserDrivenAgent(session)
        ) {
          noteSuccessfulTurn();
        }
        noteThreadTurn(session.sessionId, {
          kind: "result",
          failed: session.resultSummary.subtype === "error",
          text: parsed.result ?? "",
          resetsAt: limitResetAt(agentId),
        });
        // A `result` is not the agent going idle: background tasks can keep
        // it working afterwards. Only CLIs without state events fall back here.
        if (
          !session.emitsSessionState &&
          session.status !== "stopped" &&
          session.status !== "error"
        ) {
          const prev = session.status;
          session.status = "idle";
          session.idleSince = Date.now();
          if (prev !== "idle") {
            emitAgentStatus(agentId, "idle");
          }
          settleTurnWaiters(session, "idle");
        }
        if (
          onTurnResult(agentId, (message) => sendAgentMessage(agentId, message))
        ) {
          noteLimitStallStarted(agentId);
        }
        if (onAuthTurnResult(agentId)) {
          noteAuthStallStarted(handoffCandidates(agentId).length);
        }
      }
    } catch {
      // Non-fatal.
    }
  }
}

// ---------------------------------------------------------------------------
// restore_agent_at_turn
// ---------------------------------------------------------------------------

export async function restoreAgentAtTurn(args: {
  agentId: string;
  sourceClaudeSessionId: string | null;
  keepTurnNumber: number;
  cutoffTimestampMs: number;
  /** History to start from when the runner can't fork natively. */
  seed?: string;
  /** A message goes out right after, so the agent stays running for it. */
  resending?: boolean;
}): Promise<{ claude_session_id: string | null }> {
  const session = appState.agents.get(args.agentId);
  if (!session) {
    throw `No agent found: ${args.agentId}`;
  }
  const forkTranscript = session.runner.forkTranscript;
  if (!forkTranscript && args.seed === undefined) {
    throw `Restore-at-turn is not supported by runner "${session.runner.id}"`;
  }
  const argusSession = appState.sessions.get(session.sessionId);
  if (
    !argusSession ||
    (argusSession.kind !== "worktree" && argusSession.kind !== "project_root")
  ) {
    throw `Cannot restore agent in session kind "${argusSession?.kind ?? "unknown"}"`;
  }

  const underWay = transitionOf(args.agentId)?.kind;
  if (underWay === "waking" || underWay === "pausing") {
    // The messages it holds were written against turns being cut.
    cancelTransition(args.agentId);
  }

  return withTransition(args.agentId, "restoring", () => {
    const current = appState.agents.get(args.agentId);
    if (!current) {
      throw `No agent found: ${args.agentId}`;
    }
    if (current.paused) {
      emitHostEvent(`agent:paused:${args.agentId}`, false);
    }

    return restoreInPlace(args, current, argusSession);
  });
}

/** The kill, fork and respawn of a rewind, under its lock. */
async function restoreInPlace(
  args: Parameters<typeof restoreAgentAtTurn>[0],
  session: AgentSession,
  argusSession: Session & { path: string },
): Promise<{ claude_session_id: string | null }> {
  const forkTranscript = session.runner.forkTranscript;
  const onClaude =
    (session.runner.baseRunnerId ?? session.runner.id) === "claude-code";
  const sessionId = session.sessionId;
  // Pin status to "running" + silence the emit channel.
  session.status = "running";
  session.suppressStatus = true;

  // Kill the old handle and wait for exit.
  await retireChild(args.agentId, session.handle);

  // Fork the transcript via the runner, or fall back to seeding the history.
  let newClaudeSessionId: string | null = null;
  let seeded = false;
  if (args.keepTurnNumber > 0) {
    const sourceRef = args.sourceClaudeSessionId;
    const forked =
      forkTranscript && sourceRef
        ? await forkTranscript({
            sourceCwd: argusSession.path,
            sourceRef,
            destCwd: argusSession.path,
            destBranch: argusSession.branch,
            cutoffTimestampMs: args.cutoffTimestampMs,
            keepTurnNumber: args.keepTurnNumber,
          }).catch((e: unknown) => {
            warn(`[agent:${args.agentId}] native fork failed: ${String(e)}`);

            return { resumeRef: null };
          })
        : { resumeRef: null };
    newClaudeSessionId = forked.resumeRef;
    seeded = !newClaudeSessionId && args.seed !== undefined;
    if (!newClaudeSessionId && !seeded) {
      failRespawn(args.agentId);
      throw "Failed to truncate Claude session JSONL — nothing to resume";
    }
  }
  if (newClaudeSessionId && onClaude && args.sourceClaudeSessionId) {
    // Delete the old JSONL now that the new one is written.
    try {
      const oldFile = path.join(
        os.homedir(),
        ".claude",
        "projects",
        claudeProjectSlug(argusSession.path),
        `${args.sourceClaudeSessionId}.jsonl`,
      );
      const fs = await import("node:fs");
      fs.unlinkSync(oldFile);
    } catch (e) {
      info(`[agent:${args.agentId}] old JSONL unlink: ${String(e)}`);
    }
  }

  // The cut may drop the turns these came from; a seed is set again below.
  session.pendingSeed = undefined;
  // Respawn under the same agent slot. Passing `undefined` for model and
  // permission mode lets `startAgent` inherit both from the reused slot.
  try {
    await startAgent(
      sessionId,
      undefined,
      undefined,
      newClaudeSessionId ?? undefined,
      undefined,
      undefined,
      session.parentAgentId ?? undefined,
      args.agentId,
    );
  } catch (e) {
    failRespawn(args.agentId);
    throw e;
  }

  telemetryCapture("agent_restored", {
    is_fresh_start: args.keepTurnNumber === 0,
    keep_turn_number: args.keepTurnNumber,
    runner: telemetryRunner(session.runner),
    history: seeded ? "seeded" : "native",
  });

  const fresh = appState.agents.get(args.agentId);
  if (fresh) {
    fresh.suppressStatus = false;
    fresh.pendingSeed = seeded ? args.seed : undefined;
    // A resumed CLI says nothing until it gets a message, so no idle would come.
    fresh.status = args.resending ? "running" : "idle";
    if (!args.resending) {
      emitAgentStatus(args.agentId, "idle");
    }
  }

  // Verify the truncated JSONL.
  if (newClaudeSessionId && onClaude) {
    try {
      const fs = await import("node:fs");
      const newFile = path.join(
        os.homedir(),
        ".claude",
        "projects",
        claudeProjectSlug(argusSession.path),
        `${newClaudeSessionId}.jsonl`,
      );
      const content = fs.readFileSync(newFile, "utf8");
      const lines = content.split("\n").filter((l) => l.trim().length > 0);
      let realUserTurns = 0;
      for (const line of lines) {
        try {
          const parsed = JSON.parse(line) as Record<string, unknown>;
          if (parsed.type === "user") {
            const message = parsed.message as { content?: unknown } | undefined;
            const msgContent = Array.isArray(message?.content)
              ? (message.content as unknown[])
              : [];
            const first = msgContent[0] as { type?: string } | undefined;
            if (first?.type === "text") {
              realUserTurns += 1;
            }
          }
        } catch {
          // ignore
        }
      }
      info(
        `[agent:${args.agentId}] restored at turn ${args.keepTurnNumber}: ` +
          `claude ${newClaudeSessionId}, ${lines.length} entries, ${realUserTurns} real user turns`,
      );
    } catch (e) {
      warn(`[agent:${args.agentId}] restore JSONL verify failed: ${String(e)}`);
    }
  } else {
    info(
      `[agent:${args.agentId}] restored fresh (no --resume) at turn ${args.keepTurnNumber}`,
    );
  }

  return { claude_session_id: newClaudeSessionId };
}

/**
 * A client's start, announced as `agent:started` so every window and paired
 * device picks it up. The result's id is the agent's: a taken spare keeps its
 * own rather than the client's optimistic one.
 */
export async function launchAgent(opts: {
  sessionId: string;
  model?: string;
  permissionMode?: string;
  resumeSessionId?: string;
  appendSystemPrompt?: string;
  agentId?: string;
  runnerId?: string;
  /** A fork seeds its own transcript, so it never takes the warm spare. */
  fresh?: boolean;
}): Promise<AgentInfo> {
  const agent = await startAgent(
    opts.sessionId,
    opts.model,
    opts.permissionMode,
    opts.resumeSessionId,
    opts.appendSystemPrompt,
    undefined,
    undefined,
    undefined,
    opts.agentId,
    opts.runnerId,
    !opts.fresh,
  );
  emitHostEvent("agent:started", agent);

  return agent;
}

// ---------------------------------------------------------------------------
// stop_agent
// ---------------------------------------------------------------------------

export async function stopAgent(agentId: string): Promise<void> {
  const session = appState.agents.get(agentId);
  if (!session) {
    throw `No agent found: ${agentId}`;
  }

  cancelTransition(agentId);
  refreshPin(session);
  session.status = "stopped";

  await session.handle.kill();
  session.handle.cleanup();

  await simulatorPool.releaseSimulator(agentId);
  await webBrowserPool.releaseBrowser(agentId);

  forgetAgent(agentId);
  info(`[agent:${agentId}] stopped`);
  telemetryCapture("agent_stopped");
}

const TRANSITION_QUIT_WAIT_MS = 3000;

/**
 * Kill every live agent's runner subprocess. Intended for `before-quit`
 * cleanup so claude CLI children don't linger after Argus exits — they
 * occasionally ignore SIGTERM (blocked in MCP HTTP I/O) and pile up across
 * sessions. Best-effort and bounded by `handle.kill()`'s own backstop.
 */
export async function destroyAllAgents(): Promise<void> {
  clearSpares();
  const settled = cancelAllTransitions();
  const sessions = Array.from(appState.agents.values());
  if (sessions.length === 0) {
    return;
  }
  for (const s of sessions) {
    refreshPin(s);
  }
  info("destroyAllAgents: killing %d agent(s)", sessions.length);
  await Promise.all(
    sessions.map(async (s) => {
      try {
        await s.handle.kill();
        s.handle.cleanup();
      } catch {
        // best-effort; we're shutting down
      }
    }),
  );
  // Whatever a transition was spawning kills itself once it sees the cancel.
  await Promise.race([
    settled,
    new Promise<void>((resolve) => {
      setTimeout(resolve, TRANSITION_QUIT_WAIT_MS).unref();
    }),
  ]);
  appState.agents.clear();
}

// ---------------------------------------------------------------------------
// interrupt_agent
// ---------------------------------------------------------------------------

export async function interruptAgent(agentId: string): Promise<void> {
  const session = appState.agents.get(agentId);
  if (!session) {
    throw `No agent found: ${agentId}`;
  }
  if (session.status === "stopped" || session.status === "error") {
    return;
  }
  if (interruptWithoutTurn(agentId)) {
    return;
  }

  try {
    await session.handle.interrupt();
  } catch (e) {
    throw `Failed to interrupt agent ${agentId}: ${String(e)}`;
  }
  clearDraft(agentId);

  info(`[agent:${agentId}] interrupted`);
  telemetryCapture("agent_interrupted");
}

// ---------------------------------------------------------------------------
// wait_for_agent
// ---------------------------------------------------------------------------

export function waitForAgent(
  agentId: string,
  timeoutMs?: number,
): Promise<{ status: AgentStatusValue; result: AgentResult | null }> {
  const session = appState.agents.get(agentId);
  if (!session) {
    throw `No agent found: ${agentId}`;
  }

  if (hasAnswer(session)) {
    return Promise.resolve({
      status: session.status,
      result: session.resultSummary,
    });
  }

  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let settled = false;

    const settle = (status: AgentStatusValue) => {
      if (settled) {
        return;
      }
      settled = true;
      if (timer) {
        clearTimeout(timer);
      }
      const exitIdx = session.exitWaiters.indexOf(onExit);
      if (exitIdx !== -1) {
        session.exitWaiters.splice(exitIdx, 1);
      }
      const turnIdx = session.turnWaiters.indexOf(onTurn);
      if (turnIdx !== -1) {
        session.turnWaiters.splice(turnIdx, 1);
      }
      const finalSession = appState.agents.get(agentId);
      resolve({
        status,
        result: finalSession?.resultSummary ?? null,
      });
    };

    const onExit = (exitCode: number) => {
      settle(exitCode === 0 ? "stopped" : "error");
    };
    const onTurn = (status: AgentStatusValue) => {
      settle(status);
    };

    session.exitWaiters.push(onExit);
    session.turnWaiters.push(onTurn);

    if (timeoutMs !== undefined && timeoutMs > 0) {
      timer = setTimeout(() => {
        if (settled) {
          return;
        }
        settled = true;
        const exitIdx = session.exitWaiters.indexOf(onExit);
        if (exitIdx !== -1) {
          session.exitWaiters.splice(exitIdx, 1);
        }
        const turnIdx = session.turnWaiters.indexOf(onTurn);
        if (turnIdx !== -1) {
          session.turnWaiters.splice(turnIdx, 1);
        }
        reject(`Timeout waiting for agent ${agentId} after ${timeoutMs}ms`);
      }, timeoutMs);
    }
  });
}

// ---------------------------------------------------------------------------
// wait_for_any_agent
// ---------------------------------------------------------------------------

export function waitForAnyAgent(
  agentIds: string[],
  timeoutMs?: number,
): Promise<{
  agentId: string;
  result: AgentResult | null;
  status: AgentStatusValue;
}> {
  if (agentIds.length === 0) {
    throw `wait_for_any_agent: agent_ids must be non-empty`;
  }

  const sessions = agentIds.map((id) => {
    const s = appState.agents.get(id);
    if (!s) {
      throw `No agent found: ${id}`;
    }

    return { id, session: s };
  });

  for (const { id, session } of sessions) {
    if (hasAnswer(session)) {
      return Promise.resolve({
        agentId: id,
        result: session.resultSummary,
        status: session.status,
      });
    }
  }

  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let settled = false;
    const detachers: (() => void)[] = [];

    const settle = (
      agentId: string,
      status: AgentStatusValue,
      result: AgentResult | null,
    ) => {
      if (settled) {
        return;
      }
      settled = true;
      if (timer) {
        clearTimeout(timer);
      }
      for (const detach of detachers) {
        detach();
      }
      resolve({ agentId, result, status });
    };

    for (const { id, session } of sessions) {
      const onExit = (exitCode: number) => {
        const final = appState.agents.get(id);
        settle(
          id,
          exitCode === 0 ? "stopped" : "error",
          final?.resultSummary ?? null,
        );
      };
      const onTurn = (status: AgentStatusValue) => {
        const final = appState.agents.get(id);
        settle(id, status, final?.resultSummary ?? null);
      };

      session.exitWaiters.push(onExit);
      session.turnWaiters.push(onTurn);
      detachers.push(() => {
        const exitIdx = session.exitWaiters.indexOf(onExit);
        if (exitIdx !== -1) {
          session.exitWaiters.splice(exitIdx, 1);
        }
        const turnIdx = session.turnWaiters.indexOf(onTurn);
        if (turnIdx !== -1) {
          session.turnWaiters.splice(turnIdx, 1);
        }
      });
    }

    if (timeoutMs !== undefined && timeoutMs > 0) {
      timer = setTimeout(() => {
        if (settled) {
          return;
        }
        settled = true;
        for (const detach of detachers) {
          detach();
        }
        reject(
          `Timeout waiting for any of ${agentIds.length} agents after ${timeoutMs}ms`,
        );
      }, timeoutMs);
    }
  });
}

// ---------------------------------------------------------------------------
// send_agent_message
// ---------------------------------------------------------------------------

export interface ImageAttachment {
  data: string;
  media_type: string;
}

export function sendAgentMessage(
  agentId: string,
  message: string,
  images?: ImageAttachment[],
  opts: Omit<HeldSend, "images" | "text"> = {},
): void {
  const agentEntry = appState.agents.get(agentId);
  if (!agentEntry) {
    throw `No agent found: ${agentId}`;
  }
  if (agentEntry.status === "stopped" || agentEntry.status === "error") {
    throw `Agent is not running: ${agentId}`;
  }
  noteThreadMessage(agentEntry.sessionId, opts.displayText ?? message, {
    author: opts.author,
    authorUrl: opts.authorUrl,
  });
  noteAssistantMessage(agentEntry.sessionId);
  cancelLimitResume(agentId);
  const transition = transitionOf(agentId);
  // The old child is being killed; stdin written now would be lost.
  if (transition?.kind === "respawning" || transition?.kind === "restoring") {
    transition.settled
      .then(() => sendAgentMessage(agentId, message, images, opts))
      .catch((e) => {
        warn(`[agent:${agentId}] message after respawn failed: ${String(e)}`);
      });

    return;
  }

  const parked = isQueueParked(agentId);
  // What couldn't be delivered last time goes first.
  const sends: HeldSend[] = [
    ...(parked ? takeUndelivered(agentId) : []),
    { ...opts, text: message, images },
  ];
  const hold =
    agentEntry.paused === true ||
    transition?.kind === "waking" ||
    transition?.kind === "pausing";
  for (const send of sends) {
    if (hold) {
      holdSend(agentEntry, send);
    } else {
      writeMessage(agentId, send);
    }
  }
  if (parked) {
    unparkQueue(agentId);
  }
}

/** Put a message on the live child's stdin. */
function writeMessage(
  agentId: string,
  { text: message, images, steer, fromAgent }: HeldSend,
): void {
  const agentEntry = appState.agents.get(agentId);
  if (!agentEntry) {
    throw `No agent found: ${agentId}`;
  }
  // Track slash command usage for autocomplete sorting.
  const trimmed = message.trim();
  if (trimmed.startsWith("/")) {
    const cmdName = trimmed.slice(1).split(/\s+/)[0];
    if (cmdName) {
      const session = appState.sessions.get(agentEntry.sessionId);
      if (session?.repo_root) {
        incrementCommandMetric(session.repo_root, cmdName);
      }
    }
  }

  // A slash command has to stay first; the seed rides the next message.
  const slash = trimmed.startsWith("/");
  const seed = slash ? undefined : agentEntry.pendingSeed;
  const note = slash ? undefined : agentEntry.pendingNote;
  const mentions =
    slash || fromAgent
      ? null
      : mentionNoteForSession(agentEntry.sessionId, message);
  const seeded = seed ? withHistorySeed(seed, message) : message;
  const outgoing = [note, mentions, seeded].filter(Boolean).join("\n\n");
  try {
    agentEntry.handle.send(outgoing, images ?? [], steer ? { steer } : {});
    if (seed) {
      agentEntry.pendingSeed = undefined;
    }
    if (note) {
      agentEntry.pendingNote = undefined;
    }
  } catch (e) {
    throw `Failed to write to agent stdin: ${String(e)}`;
  }

  agentEntry.inflightPrompts += 1;

  // Busy from the moment the prompt is injected, ahead of the CLI's own
  // `session_state_changed(running)`; its `idle` flips it back.
  if (agentEntry.status !== "running") {
    agentEntry.status = "running";
    emitAgentStatus(agentId, "running");
  }
}

// ---------------------------------------------------------------------------
// MCP system messages
// ---------------------------------------------------------------------------

export interface McpSystemMessagePayload {
  tool:
    | "create_session"
    | "parent_callback"
    | "send_agent_message"
    | "spawn_agent"
    | "spawn_agents_batch";
  message: string;
  images?: ImageAttachment[];
  parentAgentId?: string;
  parentLabel?: string;
  timestamp: number;
}

function resolveParentLabel(parentAgentId: string | undefined): string {
  if (!parentAgentId) {
    return "";
  }
  const parent = appState.agents.get(parentAgentId);
  if (!parent) {
    return "";
  }
  const session = appState.sessions.get(parent.sessionId);
  if (!session) {
    return "";
  }

  return session.display_name ?? session.branch ?? "";
}

export function emitMcpSystemMessage(
  recipientAgentId: string,
  payload: Omit<McpSystemMessagePayload, "parentLabel" | "timestamp"> & {
    parentLabel?: string;
  },
): void {
  const parentLabel =
    payload.parentLabel ?? resolveParentLabel(payload.parentAgentId);
  const full: McpSystemMessagePayload = {
    tool: payload.tool,
    message: payload.message,
    images: payload.images,
    parentAgentId: payload.parentAgentId,
    parentLabel,
    timestamp: Date.now(),
  };
  emitHostEvent(`agent:mcp-message:${recipientAgentId}`, full);
}

// ---------------------------------------------------------------------------
// set_agent_model
// ---------------------------------------------------------------------------

export async function setAgentModel(
  agentId: string,
  model: string,
): Promise<void> {
  if (needsWake(agentId)) {
    await ensureAwake(agentId, "model");
  }
  const session = appState.agents.get(agentId);
  if (!session) {
    throw `No agent found: ${agentId}`;
  }
  if (session.status === "stopped" || session.status === "error") {
    throw `Agent is not running: ${agentId}`;
  }

  await session.handle.setModel(model);

  session.model = model;
  session.idleSince = Date.now();
  refreshPin(session);

  emitHostEvent(`agent:model-changed:${agentId}`, model);
  info(`[agent:${agentId}] model changed to ${model}`);
}

// ---------------------------------------------------------------------------
// set_agent_permission_mode
// ---------------------------------------------------------------------------

export async function setAgentPermissionMode(
  agentId: string,
  mode: string,
): Promise<void> {
  if (needsWake(agentId)) {
    await ensureAwake(agentId, "mode");
  }
  const session = appState.agents.get(agentId);
  if (!session) {
    throw `No agent found: ${agentId}`;
  }
  if (session.status === "stopped" || session.status === "error") {
    throw `Agent is not running: ${agentId}`;
  }

  await session.handle.setPermissionMode(mode);

  // Track plan-mode transitions so ExitPlanMode approval can restore the
  // mode the user was in beforehand. Without this, the CLI internally drops
  // to "default" after ExitPlanMode and the user gets prompted for every
  // edit until they re-toggle.
  const enteringPlan = mode === "plan" && session.permissionMode !== "plan";
  const leavingPlan = mode !== "plan" && session.permissionMode === "plan";
  if (enteringPlan) {
    session.prePlanPermissionMode = session.permissionMode ?? null;
  } else if (leavingPlan) {
    session.prePlanPermissionMode = null;
  }

  session.permissionMode = mode;
  session.idleSince = Date.now();
  refreshPin(session);

  emitHostEvent(`agent:permission-mode-changed:${agentId}`, mode);
  info(`[agent:${agentId}] permission mode changed to ${mode}`);
}

// ---------------------------------------------------------------------------
// set_agent_effort
// ---------------------------------------------------------------------------

export async function setAgentEffort(
  agentId: string,
  level: string | null,
): Promise<void> {
  if (needsWake(agentId)) {
    await ensureAwake(agentId, "effort");
  }
  const session = appState.agents.get(agentId);
  if (!session) {
    throw `No agent found: ${agentId}`;
  }
  if (session.status === "stopped" || session.status === "error") {
    throw `Agent is not running: ${agentId}`;
  }

  await session.handle.setEffort(level);
  session.effort = level;
  session.idleSince = Date.now();
  refreshPin(session);

  emitHostEvent(`agent:effort-changed:${agentId}`, level);
  info(`[agent:${agentId}] effort changed to ${level ?? "(default)"}`);
}

// ---------------------------------------------------------------------------
// list_agents
// ---------------------------------------------------------------------------

export function listAgents(sessionId: string): AgentInfo[] {
  const result: AgentInfo[] = [];
  for (const session of appState.agents.values()) {
    if (session.sessionId === sessionId) {
      result.push({
        agent_id: session.agentId,
        session_id: session.sessionId,
        status: session.status,
        parent_agent_id: session.parentAgentId,
        created_at: session.createdAt,
        model: session.model,
        runner_id: session.runner.id,
        pinned: isPinned(session.agentId),
      });
    }
  }

  return result;
}

/** Short: the pause waits on it. */
const MCP_STATUS_BEFORE_PAUSE_MS = 1500;

function spawnPaused(
  paused: AgentSession,
  mayRegister: () => boolean,
): Promise<AgentSession> {
  const { argusSession, runner, accountId } = pausedSpawn(paused);

  return spawnAgentSession({
    argusSession,
    agentId: paused.agentId,
    plan: {
      runner,
      accountId,
      onProjectAccount: false,
      model: paused.model,
      permissionMode: paused.permissionMode ?? DEFAULT_AGENT_PERMISSION_MODE,
    },
    resumeSessionId: paused.resumeRef ?? undefined,
    parentAgentId: paused.parentAgentId ?? undefined,
    previous: paused,
    reused: true,
    register: true,
    mayRegister,
  });
}

bindLifecycle({
  emitStatus: emitAgentStatus,
  respawn: (session, resumeRef) =>
    startAgent(
      session.sessionId,
      undefined,
      undefined,
      resumeRef,
      undefined,
      undefined,
      session.parentAgentId ?? undefined,
      session.agentId,
    ),
  wake: async (paused, mayRegister) => spawnPaused(paused, mayRegister),
  restoreEffort,
  beforePause: async (agent) => {
    await refreshMcpStatus(agent, MCP_STATUS_BEFORE_PAUSE_MS);
  },
  write: writeMessage,
  setInflight,
  release: (agentId) => {
    simulatorPool.releaseSimulator(agentId).catch((e) => {
      warn(`[agent:${agentId}] simulator release failed: ${String(e)}`);
    });
    webBrowserPool.releaseBrowser(agentId).catch((e) => {
      warn(`[agent:${agentId}] web browser release failed: ${String(e)}`);
    });
  },
});

export { ensureAwake, needsWake, respawnAgent } from "./lifecycle";

// ---------------------------------------------------------------------------
// respond_to_permission
// ---------------------------------------------------------------------------

export function respondToPermission(
  agentId: string,
  toolUseId: string,
  decision: "allow" | "deny",
  allowRule?: string,
  allowAll?: boolean,
  denyMessage?: string,
): void {
  const session = appState.agents.get(agentId);
  if (!session) {
    throw `No agent found: ${agentId}`;
  }

  // A secret card answered by a client that only knows Allow/Deny.
  if (isPendingSecretRequest(agentId, toolUseId)) {
    if (decision === "allow") {
      throw "This prompt asks for a secret: update Argus to answer it in its secure field.";
    }
    answerSecretRequest(agentId, toolUseId, null);

    return;
  }

  // Two attached clients can answer the same prompt; only the first reply may
  // reach the runner, a second write would desync its control protocol. Still
  // re-broadcast so the loser's UI clears.
  const pending = appState.agentPendingPermissions.get(agentId);
  if (pending && !pending.has(toolUseId)) {
    emitHostEvent(`agent:permission-resolved:${agentId}`, {
      tool_use_id: toolUseId,
      decision,
    });

    return;
  }

  try {
    session.handle.respondToPermission({
      toolUseId,
      decision,
      allowRule,
      allowAll,
      denyMessage,
    });
  } catch (e) {
    throw `Failed to write permission response to agent stdin: ${String(e)}`;
  }

  appState.agentPendingPermissions.get(agentId)?.delete(toolUseId);
  if (allowAll === true && allowRule) {
    session.allowRules = [
      ...new Set([...(session.allowRules ?? []), allowRule]),
    ];
  }

  // Tell the renderer the prompt was answered so it clears the pending state
  // and republishes the snapshot. Essential when a remote (web) client answers:
  // otherwise the renderer never learns and the tool call stays "awaiting
  // permission" forever, on the desktop and in the mirrored remote transcript.
  emitHostEvent(`agent:permission-resolved:${agentId}`, {
    tool_use_id: toolUseId,
    decision,
  });
}

// ---------------------------------------------------------------------------
// Helpers — status emission
// ---------------------------------------------------------------------------

/** Why an exit nobody asked for happened, announced with the status; a full disk is found a moment later. */
function noteStopReason(
  agent: AgentSession,
  cwd: string,
  code: number,
  signal: string | null,
): void {
  const exit = {
    code,
    signal,
    hint: agent.stderrHint ?? null,
    limitStalled: isLimitStalled(agent.agentId),
  };
  agent.stopReason = classifyStop({ ...exit, diskLow: false });
  agent.stderrHint = null;
  emitAgentStatus(agent.agentId, agent.status);
  isDiskLow(cwd)
    .then((low) => {
      if (!low || appState.agents.get(agent.agentId) !== agent) {
        return;
      }
      agent.stopReason = classifyStop({ ...exit, diskLow: true });
      emitAgentStatus(agent.agentId, agent.status);
    })
    .catch(() => undefined);
}

function emitAgentStatus(agentId: string, status: AgentStatusValue): void {
  const session = appState.agents.get(agentId);
  if (session?.suppressStatus) {
    return;
  }
  if (session) {
    refreshPin(session);
  }
  emitHostEvent(`agent:status:${agentId}`, status);
  syncDurableMeta(agentId);
}

/** A person's own agent: not a subagent, an automation run, a teammate or the assistant. */
function isUserDrivenAgent(session: AgentSession): boolean {
  const kind = appState.sessions.get(session.sessionId)?.kind;

  return (
    session.parentAgentId === null &&
    kind !== "automation_host" &&
    kind !== "assistant" &&
    !teammateThreadForSession(session.sessionId)
  );
}
