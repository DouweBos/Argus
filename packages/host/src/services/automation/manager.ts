/**
 * CRUD over automations and their runs, plus the in-memory cache both the
 * scheduler and the IPC layer read.
 *
 * Every mutation writes through to disk and emits on the host bus, so a
 * renderer, a paired Mac and the headless gateway all see the same state
 * without any of them polling.
 */

import type {
  Automation,
  AutomationTrigger,
  AutomationRun,
  CreateAutomationInput,
  RunStatus,
  ScratchSpec,
  UpdateAutomationInput,
} from "./models";
import { getClaudeAccount } from "@argus/claude-accounts";
import crypto from "node:crypto";
import fs from "node:fs";
import { emitHostEvent } from "@argus/host/bus";
import { info, warn } from "@argus/host/logger";
import { chatAutomationFor, teammateIdOfChat } from "../teammate/chatPolicy";
import { findTeammate } from "../teammate/registry";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import { computeNextRun, isValidCron, onceInstant } from "./cron";
import { effectiveRunSettings } from "./effectiveSettings";
import { cleanFollowTitles } from "./followList";
import { migrateSpendCeiling, normalizeGuardrails } from "./guardrails";
import {
  disposeAutomationHostSession,
  restoreAutomationHostSession,
} from "./hostSession";
import { deleteAllMemories } from "./memory/store";
import { automationRunDir, automationRunsDir } from "./paths";
import {
  DEFAULT_PRECHECK_TIMEOUT_SECONDS,
  normalizePrecheckTimeout,
} from "./precheck";
import {
  deleteProposalsForAutomation,
  deleteProposalsForRun,
} from "./proposals/manager";
import {
  assertValidEventTrigger,
  normalizeSignalKinds,
  normalizeSignalLabels,
} from "./signalTrigger";
import { assertValidSlackTrigger } from "./slackTrigger";
import {
  applyRetention,
  loadAutomationRuns,
  loadAutomations,
  saveAutomationRuns,
  saveAutomations,
} from "./store";
import { playbookHash, refreshBuiltIns } from "./templateSync";
import { BUILT_IN_TEMPLATES } from "./templates";

let automations: Automation[] | null = null;
let runs: AutomationRun[] | null = null;

function automationCache(): Automation[] {
  if (!automations) {
    automations = loadAutomations();
    // Fields added after an automation was written stay absent on disk until
    // the next save, so fill them in on the way out of the file.
    let migrated = false;
    for (const automation of automations) {
      automation.source_ids ??= [];
      automation.autonomy ??= null;
      automation.guardrails = normalizeGuardrails(automation.guardrails);
      migrated = migrateSpendCeiling(automation.guardrails) || migrated;
      automation.seeded_playbook_hash ??= null;
      automation.extra_instructions ??= "";
      automation.claude_account_id ??= null;
      automation.teammate_id ??= null;
      automation.precheck_command ??= "";
      automation.continue_conversation ??= false;
      automation.precheck_timeout_seconds = normalizePrecheckTimeout(
        automation.precheck_timeout_seconds,
      );
      if (automation.follows) {
        automation.follows = cleanFollowTitles(automation.follows);
      }
    }
    seedBuiltIns(automations, migrated);
  }

  return automations;
}

function runCache(): AutomationRun[] {
  if (!runs) {
    runs = loadAutomationRuns();
    // History written before reports were tracked is history you have already
    // lived through — it must not light the home screen up on first launch.
    for (const run of runs) {
      run.report_read ??= true;
      run.feedback ??= [];
      run.conversation ??= null;
    }
  }

  return runs;
}

/** Test seam: drop the cache so the next read comes off disk again. */
export function resetAutomationCache(): void {
  automations = null;
  runs = null;
}

/** `force` persists even when nothing was seeded — a migration ran. */
function seedBuiltIns(list: Automation[], force = false): void {
  let seeded = false;
  for (const [templateId, template] of Object.entries(BUILT_IN_TEMPLATES)) {
    if (list.some((a) => a.template_id === templateId)) {
      continue;
    }
    list.push(buildAutomation(template));
    seeded = true;
  }
  // A template whose playbook improved in this release reaches the copy on
  // disk here, but only while you have not edited it yourself.
  const refreshed = refreshBuiltIns(list);
  if (seeded || refreshed || force) {
    saveAutomations(list);
  }
}

/** A pin to an account that isn't signed in would only fail every run. */
function assertKnownAccount(accountId: string | null | undefined): void {
  if (accountId && !getClaudeAccount(accountId)) {
    throw `Unknown Claude account: ${accountId}`;
  }
}

function assertKnownTeammate(teammateId: string | null | undefined): void {
  if (teammateId && !findTeammate(teammateId)) {
    throw `Teammate not found: ${teammateId}`;
  }
}

function buildAutomation(input: CreateAutomationInput): Automation {
  assertKnownAccount(input.claude_account_id);
  assertKnownTeammate(input.teammate_id);
  const now = Date.now();
  const trigger = normalizeTrigger(input.trigger);
  assertValidTrigger(trigger, input.enabled ?? false, now);

  const automation: Automation = {
    id: crypto.randomUUID(),
    name: input.name.trim(),
    description: input.description?.trim() ?? "",
    enabled: input.enabled ?? false,
    trigger,
    scope: { repo_roots: input.scope?.repo_roots ?? [] },
    source_ids: input.source_ids ?? [],
    playbook: input.playbook,
    extra_instructions: input.extra_instructions ?? "",
    autonomy: input.autonomy ?? null,
    guardrails: normalizeGuardrails(input.guardrails),
    model: input.model ?? null,
    runner: input.runner ?? null,
    claude_account_id: input.claude_account_id ?? null,
    template_id: input.template_id ?? null,
    teammate_id: input.teammate_id ?? null,
    report_slack_channel: input.report_slack_channel ?? null,
    precheck_command: input.precheck_command?.trim() ?? "",
    precheck_timeout_seconds: normalizePrecheckTimeout(
      input.precheck_timeout_seconds,
    ),
    continue_conversation: input.continue_conversation ?? false,
    // Only a built-in has a fingerprint to compare a future release against.
    seeded_playbook_hash: input.template_id
      ? playbookHash(input.playbook)
      : null,
    created_at: now,
    updated_at: now,
    last_run_at: null,
    next_run_at: null,
  };
  automation.next_run_at = nextRunFor(automation, now);

  return automation;
}

/** How far in the past a one-time trigger may be armed: the scheduler's grace. */
const ONCE_PAST_GRACE_MS = 2 * 60_000;

function assertValidTrigger(
  trigger: AutomationTrigger,
  enabled: boolean,
  now: number,
): void {
  if (trigger.kind === "schedule" && !isValidCron(trigger.cron)) {
    throw `Invalid cron expression: ${trigger.cron}`;
  }
  if (trigger.kind === "signal" || trigger.kind === "webhook") {
    assertValidEventTrigger(trigger);

    return;
  }
  if (trigger.kind === "slack") {
    assertValidSlackTrigger(trigger);
  }
  if (trigger.kind !== "once") {
    return;
  }
  const instant = onceInstant(trigger.at, trigger.timezone);
  if (instant === null) {
    throw `Invalid run-once time: ${trigger.at}`;
  }
  if (enabled && instant < now - ONCE_PAST_GRACE_MS) {
    throw "That run-once time has already passed — pick a later one.";
  }
}

function normalizeTrigger(trigger: AutomationTrigger): AutomationTrigger {
  return trigger.kind === "signal"
    ? {
        ...trigger,
        on: normalizeSignalKinds(trigger.on),
        labels: normalizeSignalLabels(trigger.labels),
      }
    : trigger;
}

/** The next fire for an automation, or null when it has no clock. */
export function nextRunFor(
  automation: Automation,
  from: number,
): number | null {
  const { kind } = automation.trigger;
  // Event triggers have no clock; their events decide when they fire.
  if (
    !automation.enabled ||
    kind === "manual" ||
    kind === "signal" ||
    kind === "webhook" ||
    kind === "slack"
  ) {
    return null;
  }
  if (automation.trigger.kind === "once") {
    // Not "after `from`": a missed one-time fire stays due so the scheduler
    // can decide whether to catch it up.
    return onceInstant(automation.trigger.at, automation.trigger.timezone);
  }

  try {
    return computeNextRun(
      automation.trigger.cron,
      automation.trigger.timezone,
      from,
    );
  } catch (e) {
    warn(`automation ${automation.id}: bad cron: ${String(e)}`);

    return null;
  }
}

function persistAutomations(): void {
  saveAutomations(automationCache());
  emitHostEvent("automations:changed", listAutomations());
}

function persistRun(run: AutomationRun): void {
  runs = saveAutomationRuns(runCache());
  emitHostEvent("automation_run:changed", { ...run });
}

/**
 * Load state and reconcile it with reality. A run marked `running` on disk
 * belongs to a process that died with the app, so it is failed rather than
 * left to block its automation's schedule forever.
 */
export function initAutomations(): void {
  automationCache();
  let interrupted = 0;
  for (const run of runCache()) {
    if (run.status !== "running" && run.status !== "queued") {
      continue;
    }
    run.status = "failed";
    run.finished_at = Date.now();
    run.error = "Argus quit while this run was in progress.";
    interrupted += 1;
  }
  if (interrupted > 0) {
    runs = saveAutomationRuns(runCache());
    info(`Marked ${interrupted} interrupted automation run(s) as failed`);
  }
  for (const run of runCache()) {
    const automation = run.host_session_id
      ? getAutomation(run.automation_id)
      : null;
    if (run.host_session_id && automation) {
      restoreAutomationHostSession(run.host_session_id, {
        automationId: run.automation_id,
        runId: run.id,
        displayName: automation.name,
        ...hostSessionSettings(automation),
      });
    }
  }
}

/** The runner, model and account a run's host session is made with. */
function hostSessionSettings(automation: Automation) {
  const settings = effectiveRunSettings(automation);

  return {
    runner: settings.runner,
    claudeAccountId: settings.claude_account_id,
    model: settings.model,
  };
}

// ---------------------------------------------------------------------------
// Automations
// ---------------------------------------------------------------------------

export function listAutomations(): Automation[] {
  return automationCache().map((a) => ({ ...a }));
}

export function getAutomation(id: string): Automation | null {
  const found = automationCache().find((a) => a.id === id);
  if (found) {
    return { ...found };
  }

  // An ad-hoc run is backed by no persisted automation, so its policy is
  // resolved from a synthetic one rebuilt from the run record. Doing it here
  // means the gate, the shell guard and the MCP guards all see an ad-hoc run
  // as exactly what it is — an automation with no autonomy of its own, which
  // therefore inherits the app default and is floored by the project ceiling.
  const scratchRun = runCache().find(
    (r) => r.automation_id === id && r.scratch !== null,
  );
  if (scratchRun) {
    return scratchAutomationForRun(scratchRun);
  }

  // A teammate's conversation raises proposals as its chat automation.
  const teammateId = teammateIdOfChat(id);

  return teammateId ? chatAutomationFor(teammateId) : null;
}

/** The synthetic, never-persisted automation an ad-hoc run runs as. */
export function scratchAutomationForRun(run: AutomationRun): Automation | null {
  const spec = run.scratch;
  if (!spec) {
    return null;
  }

  return {
    id: run.automation_id,
    name: spec.name,
    description: "",
    enabled: false,
    trigger: { kind: "manual" },
    scope: { repo_roots: [...spec.scope.repo_roots] },
    source_ids: [...spec.source_ids],
    playbook: spec.playbook,
    extra_instructions: "",
    // Never a level of its own: an ad-hoc run must not be a way to ask for a
    // higher rung than the app default allows.
    autonomy: null,
    guardrails: normalizeGuardrails(spec.guardrails),
    model: spec.model,
    // An ad-hoc run has no runner of its own; it follows the app default.
    runner: null,
    claude_account_id: null,
    template_id: null,
    teammate_id: null,
    seeded_playbook_hash: null,
    precheck_command: "",
    precheck_timeout_seconds: DEFAULT_PRECHECK_TIMEOUT_SECONDS,
    continue_conversation: false,
    created_at: run.started_at,
    updated_at: run.started_at,
    last_run_at: run.started_at,
    next_run_at: null,
  };
}

export function requireAutomation(id: string): Automation {
  const found = automationCache().find((a) => a.id === id);
  if (!found) {
    throw `Automation not found: ${id}`;
  }

  return found;
}

export function createAutomation(input: CreateAutomationInput): Automation {
  if (!input.name.trim()) {
    throw "Automation name is required.";
  }
  if (!input.playbook.trim()) {
    throw "Automation playbook is required.";
  }

  const automation = buildAutomation(input);
  automationCache().push(automation);
  persistAutomations();
  if (automation.extra_instructions.trim()) {
    telemetryCapture("automation_extra_instructions_changed", {
      has_instructions: true,
    });
  }
  telemetryCapture("automation_trigger_changed", {
    trigger_kind: automation.trigger.kind,
    action: "set",
  });
  info(`Created automation ${automation.id} (${automation.name})`);

  return { ...automation };
}

export function updateAutomation(
  id: string,
  patch: UpdateAutomationInput,
  /** Ownership, which only the teammate service changes. */
  owner?: { teammate_id: string | null },
): Automation {
  const automation = requireAutomation(id);
  if (owner) {
    assertKnownTeammate(owner.teammate_id);
    automation.teammate_id = owner.teammate_id;
  }
  if (patch.claude_account_id !== automation.claude_account_id) {
    assertKnownAccount(patch.claude_account_id);
  }
  const trigger = normalizeTrigger(patch.trigger ?? automation.trigger);
  // Only an edit to the clock or the switch can arm a one-time trigger that
  // has already passed; anything else must still save.
  if (patch.trigger !== undefined || patch.enabled !== undefined) {
    assertValidTrigger(
      trigger,
      patch.enabled ?? automation.enabled,
      Date.now(),
    );
  }

  const hadInstructions = automation.extra_instructions.trim() !== "";
  const instructionsChanged =
    patch.extra_instructions !== undefined &&
    patch.extra_instructions.trim() !== automation.extra_instructions.trim();

  const previousKind = automation.trigger.kind;
  // Ownership moves memory with it, so only `owner` may change it.
  const { teammate_id: _ignored, ...fields } =
    patch as UpdateAutomationInput & {
      teammate_id?: unknown;
    };
  Object.assign(automation, fields, { trigger, updated_at: Date.now() });
  automation.guardrails = normalizeGuardrails(automation.guardrails);
  automation.precheck_command = automation.precheck_command.trim();
  automation.precheck_timeout_seconds = normalizePrecheckTimeout(
    automation.precheck_timeout_seconds,
  );
  if (patch.next_run_at === undefined) {
    // The clock changed, or the switch did — either way the old fire is stale.
    automation.next_run_at = nextRunFor(automation, Date.now());
  }
  persistAutomations();
  if (trigger.kind !== previousKind) {
    telemetryCapture("automation_trigger_changed", {
      trigger_kind: trigger.kind,
      action: "set",
    });
  }
  if (instructionsChanged) {
    const hasInstructions = automation.extra_instructions.trim() !== "";
    // An edit to existing text is not news; adding or clearing it is.
    if (hasInstructions !== hadInstructions) {
      telemetryCapture("automation_extra_instructions_changed", {
        has_instructions: hasInstructions,
      });
    }
  }

  return { ...automation };
}

/** A signal trigger's Following list; only `follows.ts` writes it. */
export function setAutomationFollows(
  id: string,
  follows: NonNullable<Automation["follows"]>,
): Automation {
  const automation = requireAutomation(id);
  automation.follows = follows;
  persistAutomations();

  return { ...automation };
}

export function setAutomationEnabled(id: string, enabled: boolean): Automation {
  return updateAutomation(id, { enabled });
}

export function deleteAutomation(id: string): void {
  const list = automationCache();
  const index = list.findIndex((a) => a.id === id);
  if (index === -1) {
    throw `Automation not found: ${id}`;
  }
  list.splice(index, 1);

  for (const run of runCache()) {
    if (run.automation_id === id && run.host_session_id) {
      disposeAutomationHostSession(run.host_session_id);
    }
  }
  runs = runCache().filter((r) => r.automation_id !== id);
  saveAutomationRuns(runs);
  deleteProposalsForAutomation(id);
  deleteAllMemories({ kind: "automation", id });

  try {
    fs.rmSync(automationRunsDir(id), { force: true, recursive: true });
  } catch (e) {
    warn(`automation ${id}: could not remove run directories: ${String(e)}`);
  }

  persistAutomations();
  emitHostEvent("automation_run:changed", null);
}

/**
 * Put back an automation `deleteAutomation` removed, with the same id and its
 * run history. Its folders and proposals are the caller's to restore.
 */
export function restoreAutomation(
  automation: Automation,
  history: AutomationRun[],
): Automation {
  if (automationCache().some((a) => a.id === automation.id)) {
    throw `Automation already exists: ${automation.id}`;
  }
  const restored: Automation = {
    ...automation,
    next_run_at: nextRunFor(automation, Date.now()),
  };
  automationCache().push(restored);
  const known = new Set(runCache().map((r) => r.id));
  runs = saveAutomationRuns([
    ...runCache(),
    ...history.filter((r) => !known.has(r.id)),
  ]);
  persistAutomations();
  emitHostEvent("automation_run:changed", null);

  return { ...restored };
}

/**
 * Record that an automation fired. The clock is not touched here — the
 * scheduler owns `next_run_at`, so a manual run never shifts a schedule.
 */
export function markAutomationFired(id: string, at: number): void {
  const automation = requireAutomation(id);
  automation.last_run_at = at;
  persistAutomations();
}

/** A one-time trigger has had its moment: pause it so it never fires again. */
export function retireOnceAutomation(id: string): void {
  const automation = requireAutomation(id);
  automation.enabled = false;
  automation.next_run_at = null;
  automation.updated_at = Date.now();
  persistAutomations();
}

/** Recompute `next_run_at` without recording a fire. */
export function rescheduleAutomation(id: string, from: number): void {
  const automation = requireAutomation(id);
  automation.next_run_at = nextRunFor(automation, from);
  persistAutomations();
}

// ---------------------------------------------------------------------------
// Runs
// ---------------------------------------------------------------------------

/** Ad-hoc runs, newest first — the ones no automation backs. */
export function listScratchRuns(): AutomationRun[] {
  return runCache()
    .filter((r) => r.scratch !== null)
    .sort((a, b) => b.started_at - a.started_at)
    .map((r) => ({ ...r }));
}

export function listAutomationRuns(automationId?: string): AutomationRun[] {
  return runCache()
    .filter((r) => !automationId || r.automation_id === automationId)
    .sort((a, b) => b.started_at - a.started_at)
    .map((r) => ({ ...r }));
}

export function getAutomationRun(runId: string): AutomationRun | null {
  const found = runCache().find((r) => r.id === runId);

  return found ? { ...found } : null;
}

/** Whether this automation already has a run in flight. */
export function hasActiveRun(automationId: string): boolean {
  return runCache().some(
    (r) =>
      r.automation_id === automationId &&
      (r.status === "queued" || r.status === "running"),
  );
}

export function createRun(
  automationId: string,
  status: RunStatus,
  triggerReason: string,
  error: string | null = null,
  scratch: ScratchSpec | null = null,
): AutomationRun {
  const now = Date.now();
  const run: AutomationRun = {
    id: crypto.randomUUID(),
    automation_id: automationId,
    scratch,
    status,
    trigger_reason: triggerReason,
    started_at: now,
    finished_at: status === "queued" || status === "running" ? null : now,
    host_session_id: null,
    host_agent_id: null,
    cost_usd: null,
    report_markdown: null,
    report_blocks: null,
    error,
    report_read: false,
    feedback: [],
    conversation: null,
  };

  runCache().push(run);
  persistRun(run);

  return { ...run };
}

export function updateRun(
  runId: string,
  patch: Partial<Omit<AutomationRun, "automation_id" | "id">>,
): AutomationRun {
  const run = runCache().find((r) => r.id === runId);
  if (!run) {
    throw `Automation run not found: ${runId}`;
  }
  const hadReport = hasReport(run);
  Object.assign(run, patch);
  const superseded = hadReport || !hasReport(run) ? [] : supersedeReports(run);
  persistRun(run);
  for (const other of superseded) {
    emitHostEvent("automation_run:changed", { ...other });
  }

  return { ...run };
}

/** A report worth chasing: written, unread, and not yet replaced. */
export function hasUnreadReport(run: AutomationRun): boolean {
  return !run.report_read && hasReport(run);
}

function hasReport(run: AutomationRun): boolean {
  return (
    (run.report_blocks?.length ?? 0) > 0 || (run.report_markdown ?? "") !== ""
  );
}

/**
 * Only the newest report of an automation is worth chasing, so an earlier one
 * counts as read the moment it is replaced. Returns what changed, for the bus.
 *
 * Ad-hoc runs supersede nothing: they share a retention bucket but not an
 * identity, so one quick run must not retire an unrelated one's report.
 */
function supersedeReports(run: AutomationRun): AutomationRun[] {
  if (run.scratch) {
    return [];
  }
  const superseded: AutomationRun[] = [];
  for (const other of runCache()) {
    if (
      other.id === run.id ||
      other.scratch ||
      other.report_read ||
      other.started_at > run.started_at ||
      other.automation_id !== run.automation_id
    ) {
      continue;
    }
    other.report_read = true;
    superseded.push(other);
  }

  return superseded;
}

/** Mark a report as looked at. Idempotent — an already-read run emits nothing. */
export function markRunReportRead(runId: string): AutomationRun {
  const run = runCache().find((r) => r.id === runId);
  if (!run) {
    throw `Automation run not found: ${runId}`;
  }
  if (run.report_read) {
    return { ...run };
  }
  run.report_read = true;
  persistRun(run);

  return { ...run };
}

/**
 * Delete a run outright — the record, its report, its working directory and
 * the proposals it emitted. An in-flight run has to be cancelled first: the
 * agent would keep writing to a record nobody is keeping.
 */
export function deleteRun(runId: string): void {
  const list = runCache();
  const index = list.findIndex((r) => r.id === runId);
  if (index === -1) {
    throw `Automation run not found: ${runId}`;
  }
  const run = list[index];
  if (run.status === "queued" || run.status === "running") {
    throw "Cancel the run before deleting it.";
  }
  if (run.host_session_id) {
    disposeAutomationHostSession(run.host_session_id);
  }
  list.splice(index, 1);
  runs = list;
  saveAutomationRuns(runs);
  deleteProposalsForRun(runId);

  try {
    fs.rmSync(automationRunDir(run.automation_id, run.id), {
      force: true,
      recursive: true,
    });
  } catch (e) {
    warn(`run ${runId}: could not remove its directory: ${String(e)}`);
  }

  emitHostEvent("automation_run:changed", null);
}

/** Retention applied on demand, e.g. after a bulk import. */
export function pruneRuns(): void {
  runs = applyRetention(runCache());
  saveAutomationRuns(runs);
}
