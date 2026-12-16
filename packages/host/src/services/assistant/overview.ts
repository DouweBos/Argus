/**
 * Automations and teammates as the assistant reads them: what runs when, in
 * which projects, for whom, and how it last went.
 */

import type { Automation, AutomationRun } from "../automation/models";
import { argusLink } from "../../lib/argusLink";
import { effectiveRunSettings } from "../automation/effectiveSettings";
import { listAutomationRuns, listAutomations } from "../automation/manager";
import { listMemories } from "../automation/memory/store";
import { teammateDetail } from "../teammate/manager";
import { findTeammate } from "../teammate/registry";
import { teammateSummaries } from "../teammate/summaries";
import { triggerLabel } from "./automations";
import { followSummaries } from "./follows";

const iso = (ms: number | null | undefined) =>
  ms ? new Date(ms).toISOString() : null;

function runLine(run: AutomationRun) {
  return {
    id: run.id,
    status: run.status,
    reason: run.trigger_reason,
    started_at: iso(run.started_at),
    finished_at: iso(run.finished_at),
    cost_usd: run.cost_usd,
    error: run.error,
    link: argusLink.run(run.automation_id, run.id),
  };
}

function lastRun(automationId: string) {
  const run = listAutomationRuns(automationId)[0];

  return run ? runLine(run) : null;
}

function teammateRef(id: string | null) {
  const teammate = findTeammate(id);

  return teammate
    ? { id: teammate.id, name: teammate.name, handle: teammate.handle }
    : null;
}

function automationLine(automation: Automation) {
  return {
    id: automation.id,
    name: automation.name,
    link: argusLink.automation(automation.id),
    description: automation.description,
    enabled: automation.enabled,
    schedule: triggerLabel(automation.trigger),
    projects: automation.scope.repo_roots,
    teammate: teammateRef(automation.teammate_id),
    next_run_at: iso(automation.next_run_at),
    last_run: lastRun(automation.id),
  };
}

export function automationOverview() {
  return listAutomations().map(automationLine);
}

/** One automation in full, with its recent runs. */
export function automationDetail(id: string, runs = 10) {
  const automation = listAutomations().find((a) => a.id === id);
  if (!automation) {
    throw `Automation not found: ${id}. Use list_automations for the ids.`;
  }
  const owner = automation.teammate_id
    ? ({ kind: "teammate", id: automation.teammate_id } as const)
    : ({ kind: "automation", id } as const);

  return {
    ...automationLine(automation),
    trigger: automation.trigger,
    playbook: automation.playbook,
    extra_instructions: automation.extra_instructions,
    autonomy: automation.autonomy,
    guardrails: automation.guardrails,
    model: automation.model,
    runner: automation.runner,
    claude_account_id: automation.claude_account_id,
    // What runs use: unset fields of a teammate's job follow the teammate.
    effective: effectiveRunSettings(automation),
    source_ids: automation.source_ids,
    following:
      automation.trigger.kind === "signal"
        ? followSummaries(automation.id)
        : [],
    memory_count: listMemories(owner).length,
    recent_runs: listAutomationRuns(id)
      .slice(0, runs)
      .map((run) => ({
        ...runLine(run),
        report: run.report_markdown?.slice(0, 600) ?? null,
      })),
  };
}

export function teammateOverview() {
  return teammateSummaries().map((summary) => {
    const { teammate } = summary;

    return {
      id: teammate.id,
      name: teammate.name,
      link: argusLink.teammate(teammate.id),
      handle: teammate.handle,
      tagline: teammate.tagline,
      enabled: teammate.enabled,
      projects: teammate.scope.repo_roots,
      working: summary.working ?? false,
      last_run_at: iso(summary.last_run_at),
      jobs: listAutomations()
        .filter((a) => a.teammate_id === teammate.id)
        .map((a) => ({
          id: a.id,
          name: a.name,
          enabled: a.enabled,
          schedule: triggerLabel(a.trigger),
          last_run: lastRun(a.id),
        })),
    };
  });
}

/** One teammate in full: its soul, settings and each job's recent runs. */
export function teammateFull(id: string, runs = 5) {
  const detail = teammateDetail(id);

  return {
    ...detail.teammate,
    soul: detail.soul,
    memory_count: detail.memory_count,
    jobs: detail.duties.map((duty) => ({
      id: duty.id,
      name: duty.name,
      enabled: duty.enabled,
      schedule: triggerLabel(duty.trigger),
      projects: duty.scope.repo_roots,
      recent_runs: listAutomationRuns(duty.id).slice(0, runs).map(runLine),
    })),
  };
}
