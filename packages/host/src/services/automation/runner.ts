/**
 * Executing one automation run.
 *
 * Creates the neutral host session, starts an agent in it, hands it the
 * playbook, waits for the turn to finish and records the result. A `propose`
 * run is held read-only by plan mode plus a pre-hook that answers every
 * request; higher rungs run in `auto` and are held by the ladder. The agent's
 * final message is the report.
 */

import type {
  Automation,
  AutomationEvent,
  AutomationGuardrails,
  AutomationRun,
  AutonomyLevel,
} from "./models";
import type { GatheredSignals } from "../signals/registry";
import type { WorkItem } from "../signals/types";
import { classifyRunFailure } from "@argus/claude-accounts";
import type { RemoteMcpServerStatus } from "@argus/remote-protocol";
import fs from "node:fs";
import { emitHostEvent } from "@argus/host/bus";
import { error, info } from "@argus/host/logger";
import { appState } from "../../state";
import {
  sendAgentMessage,
  startAgent,
  stopAgent,
  waitForAgent,
} from "../agent/agentService";
import { accountForSession } from "../agent/projectAccount";
import { ensureRepoRegistered } from "../mcp/projects";
import { DEFAULT_RUNNER_ID, sessionRunnerId } from "../session/models";
import { gatherSignals, screenWorkItems } from "../signals/registry";
import { FOLLOW_EVENT_ORIGIN } from "../signals/types";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import {
  accountPinError,
  accountPinState,
  runAccountOrder,
} from "./accountPin";
import { resolveHostAutonomy } from "./autonomy";
import {
  captureMissingConnectors,
  neededConnectors,
  runMcpServers,
} from "./connectorCheck";
import { CONTINUED_PREAMBLE, continuationFor } from "./continuation";
import { effectiveRunSettings } from "./effectiveSettings";
import {
  createAutomationHostSession,
  disposeAutomationHostSession,
} from "./hostSession";
import {
  createRun,
  getAutomationRun,
  hasActiveRun,
  markAutomationFired,
  requireAutomation,
  updateRun,
} from "./manager";
import { automationRunDir } from "./paths";
import { runPrecheck } from "./precheck";
import { buildPrompt } from "./runPrompt";
import { scopeAvailability, scopeAvailabilityBlock } from "./scopeAvailability";
import { dailyBudgetBlock, runBudgetBlock, runSpendUsd } from "./spend";

/** The event items, de-duplicated and screened like any fetched signal. */
async function eventSignals(items: WorkItem[]): Promise<GatheredSignals> {
  const unique = [...new Map(items.map((i) => [i.external_id, i])).values()];
  const screened = await screenWorkItems(unique);

  return {
    items: screened.items,
    instructions: [],
    unavailable: [],
    withheld: screened.withheld,
  };
}

/** How often a run's spend is compared against its ceiling. */
const COST_POLL_MS = 15 * 1000;

/**
 * How long a run may take before it is abandoned, from its `max_run_minutes`
 * guardrail. Nobody is watching an automation, so an agent that stalls on a
 * prompt must not hold its schedule hostage forever — but a triage playbook
 * reading a whole nightly CI run legitimately needs longer than the default.
 */
function runTimeoutMs(maxRunMinutes: number): number {
  return maxRunMinutes * 60 * 1000;
}

/**
 * A `propose` run goes back into plan mode, so the CLI refuses edits itself
 * rather than Argus trying to name every spelling of a write. What made that
 * hang before was not the mode but the silence: an unanswered prompt at 07:30
 * ran out the 20-minute clock. The pre-hook now answers every request a
 * read-only run makes — see `automationPermissionPreHook`. Higher rungs act by
 * definition, so they stay in `auto` and are held by the ladder instead.
 */
function permissionModeFor(autonomy: AutonomyLevel): "auto" | "plan" {
  return autonomy === "propose" ? "plan" : "auto";
}

/** A run a follow fired, or a catch-up even with nothing found, stays inside Argus. */
export function followedFlags(
  events: AutomationEvent[] | undefined,
  catchUpSince: number | undefined,
): Pick<AutomationRun, "catch_up_since" | "followed"> | null {
  if (catchUpSince !== undefined) {
    return { followed: true, catch_up_since: catchUpSince };
  }

  return events?.some((e) => e.origin === FOLLOW_EVENT_ORIGIN)
    ? { followed: true }
    : null;
}

/**
 * Fire an automation. Returns as soon as the run record exists — the session
 * and agent come up asynchronously and progress is published on
 * `automation_run:changed`.
 */
export function startAutomationRun(
  automationId: string,
  triggerReason: string,
  {
    events,
    catchUpSince,
  }: {
    events?: AutomationEvent[];
    /** A catch-up's look back starts here; it is a followed run, events or not. */
    catchUpSince?: number;
  } = {},
): AutomationRun {
  const automation = requireAutomation(automationId);

  if (hasActiveRun(automationId)) {
    return createRun(
      automationId,
      "skipped",
      triggerReason,
      "The previous run is still in progress.",
    );
  }

  // The budget is a limit, not a report: a run that would exceed it does not
  // happen at all.
  const overBudget = dailyBudgetBlock();
  if (overBudget) {
    return createRun(
      automationId,
      "skipped",
      triggerReason,
      `Skipped — ${overBudget}.`,
    );
  }

  // Nothing in scope is readable — usually an external drive that isn't
  // plugged in. A report written from no evidence is worse than no report.
  const unreachable = scopeAvailabilityBlock(automation.scope.repo_roots);
  if (unreachable) {
    return createRun(
      automationId,
      "skipped",
      triggerReason,
      `Skipped — ${unreachable}.`,
    );
  }

  const created = createRun(automationId, "running", triggerReason);
  // Anything a follow fired stays inside Argus (see `followedRun.ts`).
  const flags = followedFlags(events, catchUpSince);
  const run = flags ? updateRun(created.id, flags) : created;
  markAutomationFired(automationId, run.started_at);
  executeRun({ ...automation }, run.id, events);

  return run;
}

/**
 * Drive one run to completion in the background. The same path for a scheduled
 * run and an ad-hoc one — an ad-hoc run differs only in that its `Automation`
 * is synthetic, never in how it is executed or what it is held to.
 */
export function executeRun(
  automation: Automation,
  runId: string,
  events?: AutomationEvent[],
): void {
  execute(automation, runId, events).catch((e: unknown) => {
    const message = typeof e === "string" ? e : String(e);
    // The run record shows the message; the log gets the stack, because a
    // crash here happens unattended and there is nothing else to go on.
    error(
      `automation run ${runId} failed: ${e instanceof Error ? (e.stack ?? message) : message}`,
    );
    finishRun(runId, "failed", { error: message });
  });
}

async function execute(
  automation: Automation,
  runId: string,
  events?: AutomationEvent[],
): Promise<void> {
  // A project whose drive is out is dropped from the run rather than failing
  // it: the other projects in scope are still worth looking at, and the agent
  // is told which ones it could not see.
  const scope = scopeAvailability(automation.scope.repo_roots);
  for (const skipped of scope.unavailable) {
    info(
      `automation ${automation.id}: ${skipped.repo_root} is on ${skipped.volume}, which isn't connected`,
    );
  }

  if (!(await precheckPasses(automation, runId, scope.available))) {
    return;
  }

  for (const repoRoot of scope.available) {
    try {
      ensureRepoRegistered(repoRoot);
    } catch (e) {
      info(`automation ${automation.id}: skipping ${repoRoot}: ${String(e)}`);
    }
  }

  // An event-started run is about the items that fired it, not the backlog;
  // otherwise native sources are fetched here and agent-mode ones hand the
  // agent instructions to fetch for itself.
  const eventItems = events?.flatMap((e) => e.items) ?? [];
  const signals =
    eventItems.length > 0
      ? await eventSignals(eventItems)
      : await gatherSignals({
          sourceIds: automation.source_ids,
          repoRoots: scope.available,
        });

  const settings = effectiveRunSettings(automation);
  const session = createAutomationHostSession({
    automationId: automation.id,
    runId,
    displayName: automation.name,
    runner: settings.runner,
    model: settings.model,
    claudeAccountId: settings.claude_account_id,
  });

  // Custom runners bring their own credentials, so a pin means nothing there.
  const defaultRunner = sessionRunnerId(session) === DEFAULT_RUNNER_ID;
  const pinnedId = defaultRunner ? settings.claude_account_id : null;
  telemetryCapture("automation_run_started", {
    account_pin: accountPinState(pinnedId),
  });
  // Running on another account would quietly lose whatever the pin was for.
  const pinError = accountPinError(pinnedId);
  if (pinError) {
    disposeAutomationHostSession(session.id);
    finishRun(runId, "failed", { error: pinError });

    return;
  }
  updateRun(runId, { host_session_id: session.id });

  const continuation = await continuationFor(automation, runId, session);
  if (continuation.conversation) {
    updateRun(runId, { conversation: continuation.conversation });
  }

  // A run Following fired only reads, reports and proposes, whatever its rung.
  const autonomy = getAutomationRun(runId)?.followed
    ? "propose"
    : resolveHostAutonomy(automation);
  const { guardrails } = settings;
  const permissionMode = permissionModeFor(autonomy);
  const needed = neededConnectors(automation);
  const promptFor = (servers: RemoteMcpServerStatus[] | null) => {
    const playbookPrompt = buildPrompt(
      automation,
      signals,
      autonomy,
      scope,
      events,
      getAutomationRun(runId)?.catch_up_since ?? null,
      servers,
    );

    return continuation.resumeRef
      ? `${CONTINUED_PREAMBLE}\n\n${playbookPrompt}`
      : playbookPrompt;
  };

  // A spent plan limit on one Claude account says nothing about the others, so
  // an unpinned run moves on to the next one before giving up, unless opted out.
  const accounts = runAccountOrder({
    pinnedId,
    sessionAccountId: accountForSession(session).accountId,
    retryOtherAccounts: guardrails.retry_other_accounts,
    defaultRunner,
  });

  for (const [attempt, accountId] of accounts.entries()) {
    const live = appState.sessions.get(session.id);
    if (accountId && live) {
      live.claude_account_id = accountId;
    }

    const agentInfo = await startAgent(
      session.id,
      settings.model ?? undefined,
      permissionMode,
      continuation.resumeRef,
    );
    updateRun(runId, { host_agent_id: agentInfo.agent_id });
    // Each account has its own connectors, so this is asked per attempt.
    const servers = await runMcpServers(agentInfo.agent_id, needed);
    captureMissingConnectors(needed, servers);
    const prompt = promptFor(servers);

    // Without this the renderer never registers the agent or subscribes to its
    // event channels, and the session view falls back to the "Start agent"
    // panel — a backend-initiated spawn is invisible to the UI otherwise.
    emitHostEvent("agent:started", {
      agent_id: agentInfo.agent_id,
      session_id: agentInfo.session_id,
      status: agentInfo.status,
      permission_mode: permissionMode,
      parent_agent_id: agentInfo.parent_agent_id,
      created_at: agentInfo.created_at,
      initial_prompt: prompt,
      model: agentInfo.model,
    });

    const settled = await driveRunAgent({
      agentId: agentInfo.agent_id,
      guardrails,
      prompt,
      runId,
      retryOnRateLimit: attempt < accounts.length - 1,
    });
    if (settled !== "rate_limited") {
      return;
    }
    info(
      `automation run ${runId}: account ${accountId} hit its plan limit, retrying on ${accounts[attempt + 1]}`,
    );
  }
}

/**
 * Run the automation's precheck, if it has one, and skip the run when it
 * fails. It runs in the first reachable project in scope — runs have no
 * worktree of their own — or the run's own directory without one.
 */
async function precheckPasses(
  automation: Automation,
  runId: string,
  repoRoots: string[],
): Promise<boolean> {
  const command = automation.precheck_command.trim();
  if (!command) {
    return true;
  }
  let cwd = repoRoots[0];
  if (!cwd) {
    cwd = automationRunDir(automation.id, runId);
    fs.mkdirSync(cwd, { recursive: true });
  }
  const result = await runPrecheck(
    command,
    cwd,
    automation.precheck_timeout_seconds,
  );
  telemetryCapture("automation_precheck_ran", { outcome: result.outcome });
  if (result.outcome === "passed") {
    return true;
  }
  info(`automation run ${runId}: precheck ${result.outcome}, skipping`);
  finishRun(runId, "skipped", { error: result.reason });

  return false;
}

export function finishRun(
  runId: string,
  status: AutomationRun["status"],
  patch: Partial<AutomationRun> = {},
): void {
  const existing = getAutomationRun(runId);
  if (!existing || existing.finished_at !== null) {
    return;
  }
  updateRun(runId, { status, finished_at: Date.now(), ...patch });
}

/**
 * Poll the run's spend while its agent works. The ceiling has to be enforced
 * mid-flight: a fan-out's cost is only knowable as its children finish, and by
 * the time the host's own turn ends the money is gone.
 */
function watchRunCost(
  runId: string,
  maxCostUsdPerRun: number,
  stop: () => Promise<void>,
): NodeJS.Timeout {
  const timer = setInterval(() => {
    if (!runBudgetBlock(runId, maxCostUsdPerRun)) {
      return;
    }
    clearInterval(timer);
    info(`automation run ${runId}: cost ceiling reached, stopping the agent`);
    stop().catch(() => {});
  }, COST_POLL_MS);

  return timer;
}

export async function stopAgentQuietly(agentId: string): Promise<void> {
  const agent = appState.agents.get(agentId);
  if (!agent || agent.status === "stopped" || agent.status === "error") {
    return;
  }
  try {
    await stopAgent(agentId);
  } catch (e) {
    info(`automation: stopping agent ${agentId} failed: ${String(e)}`);
  }
}

/**
 * Send one prompt to the run's agent, wait it out, and settle the run record.
 * Shared with the feedback turn, which picks the same agent back up on a run
 * that already finished once. Always leaves the agent stopped.
 */
export async function driveRunAgent(args: {
  agentId: string;
  guardrails: AutomationGuardrails;
  prompt: string;
  runId: string;
  /** Leave the run open when the account's plan limit is spent. */
  retryOnRateLimit?: boolean;
}): Promise<"rate_limited" | "settled"> {
  const { agentId, guardrails, prompt, runId } = args;

  sendAgentMessage(agentId, prompt);
  // The renderer only draws user bubbles for sends it made itself.
  emitHostEvent(`agent:remote-message:${agentId}`, {
    message: prompt,
    author: "Automation",
  });

  const costWatch = watchRunCost(runId, guardrails.max_cost_usd_per_run, () =>
    stopAgentQuietly(agentId),
  );

  let outcome: Awaited<ReturnType<typeof waitForAgent>>;
  try {
    outcome = await waitForAgent(
      agentId,
      runTimeoutMs(guardrails.max_run_minutes),
    );
  } catch {
    clearInterval(costWatch);
    await stopAgentQuietly(agentId);
    // The agent id means nothing to whoever reads the run; the limit it hit,
    // and where to raise it, is the only actionable part.
    finishRun(runId, "failed", {
      error: `Stopped after ${guardrails.max_run_minutes} minutes — the run hit its time limit. Raise it in the automation's guardrails if this playbook needs longer.`,
      cost_usd: runSpendUsd(runId),
    });

    return "settled";
  }
  clearInterval(costWatch);

  const spent = runSpendUsd(runId);
  const overRunBudget = runBudgetBlock(runId, guardrails.max_cost_usd_per_run);
  if (overRunBudget) {
    await stopAgentQuietly(agentId);
    finishRun(runId, "failed", {
      cost_usd: spent,
      report_markdown: outcome.result?.result ?? null,
      error: `Stopped — ${overRunBudget}.`,
    });

    return "settled";
  }

  const result = outcome.result;
  const failed = outcome.status === "error" || result?.subtype === "error";
  if (
    failed &&
    args.retryOnRateLimit &&
    classifyRunFailure(result?.result ?? "") === "rate_limited"
  ) {
    await stopAgentQuietly(agentId);

    return "rate_limited";
  }
  finishRun(runId, failed ? "failed" : "succeeded", {
    cost_usd: spent || (result?.total_cost_usd ?? null),
    report_markdown: result?.result ?? null,
    error: failed
      ? (result?.result ?? "The run's agent exited with an error.")
      : null,
  });

  await stopAgentQuietly(agentId);

  return "settled";
}

/** Stop a run that is still in flight. */
export async function cancelAutomationRun(
  runId: string,
): Promise<AutomationRun> {
  const run = getAutomationRun(runId);
  if (!run) {
    throw `Automation run not found: ${runId}`;
  }
  if (run.finished_at !== null) {
    return run;
  }
  if (run.host_agent_id) {
    await stopAgentQuietly(run.host_agent_id);
  }
  finishRun(runId, "cancelled", { error: null });

  return getAutomationRun(runId) ?? run;
}
