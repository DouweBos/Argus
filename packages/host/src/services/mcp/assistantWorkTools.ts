/**
 * The assistant's tools for automations, teammates and widgets: read them, and change
 * them through the app's own services with a change card and Undo. Deletes
 * and moves wait for the user's yes in the chat.
 */

import {
  CreateAutomationInput,
  CreateTeammateInput,
  TeammateClearableField,
  UpdateAutomationInput,
  UpdateTeammateInput,
} from "@argus/remote-protocol";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { argusLink } from "../../lib/argusLink";
import {
  assistantCreateAutomation,
  assistantDeleteAutomation,
  assistantRunAutomation,
  assistantSetAutomationEnabled,
  assistantUpdateAutomation,
} from "../assistant/automations";
import { CATCH_UP_OFFER } from "../assistant/catchUp";
import { confirmationNeeded } from "../assistant/confirm";
import { assistantFollow, assistantUnfollow } from "../assistant/follows";
import {
  automationDetail,
  automationOverview,
  teammateFull,
  teammateOverview,
} from "../assistant/overview";
import {
  assistantAddJob,
  assistantCreateTeammate,
  assistantDeleteTeammate,
  assistantMoveAutomation,
  assistantRemoveJob,
  assistantSetTeammateEnabled,
  assistantUpdateTeammate,
} from "../assistant/teammates";
import { changeResult } from "../assistant/undo";
import { requireAutomation } from "../automation/manager";
import { requireTeammate } from "../teammate/manager";
import { registerAssistantBlueprintTools } from "./assistantBlueprintTools";
import { attempt, json } from "./assistantToolKit";
import { registerAssistantUpkeepTools } from "./assistantUpkeepTools";
import { registerAssistantWidgetTools } from "./assistantWidgetTools";

const DAY_MS = 24 * 60 * 60_000;

const automationId = z
  .string()
  .describe("The automation's id, from list_automations.");
const teammateId = z
  .string()
  .describe("The teammate's id, from list_teammates.");
const confirmation = z
  .string()
  .optional()
  .describe(
    "Leave out at first. The first call tells you what to ask the user and gives the code to pass once they say yes.",
  );

export function registerAssistantWorkTools(server: McpServer): void {
  registerAssistantUpkeepTools(server);
  registerAssistantBlueprintTools(server);
  registerAssistantWidgetTools(server);
  server.tool(
    "list_automations",
    "Every automation, teammates' jobs included: schedule, on or off, projects, owning teammate, next run and how the last run went.",
    {},
    () => attempt(() => json(automationOverview())),
  );

  server.tool(
    "get_automation",
    "One automation in full: trigger, playbook, autonomy, guardrails, model, memory count and its recent runs with their outcome and report.",
    {
      automation_id: automationId,
      runs: z.number().int().min(1).max(50).optional(),
    },
    ({ automation_id, runs }) =>
      attempt(() => json(automationDetail(automation_id, runs))),
  );

  server.tool(
    "list_teammates",
    "Every teammate: handle, tagline, on or off, projects, whether it's working, and its jobs with their schedule and last run.",
    {},
    () => attempt(() => json(teammateOverview())),
  );

  server.tool(
    "get_teammate",
    "One teammate in full: settings, soul (its standing instructions), memory count and each job's recent runs.",
    {
      teammate_id: teammateId,
      runs: z.number().int().min(1).max(20).optional(),
    },
    ({ teammate_id, runs }) =>
      attempt(() => json(teammateFull(teammate_id, runs))),
  );

  server.tool(
    "create_automation",
    'Create an automation. New ones start off unless `enabled` is true; a schedule trigger is `{ kind: "schedule", cron, timezone, catch_up }`. The user sees it with Undo.',
    { input: CreateAutomationInput },
    ({ input }) =>
      attempt(() => {
        const { automation, change } = assistantCreateAutomation(input);

        return changeResult(change, {
          automation_id: automation.id,
          link: argusLink.automation(automation.id),
        });
      }),
  );

  server.tool(
    "update_automation",
    "Change an automation's or a teammate job's fields: name, trigger, playbook, projects (`scope.repo_roots`), autonomy, model and the rest. Only the keys you pass change; objects are replaced whole. The user sees it with Undo.",
    { automation_id: automationId, patch: UpdateAutomationInput },
    ({ automation_id, patch }) =>
      attempt(() =>
        changeResult(assistantUpdateAutomation(automation_id, patch).change),
      ),
  );

  server.tool(
    "follow",
    "Follow a Slack thread or channel, a GitHub pull request, or a Linear issue or project on a signal automation or teammate job, so it fires on what happens there. For a pull request, pass the feature terms people would use for it in Slack; its linked Linear issues and their projects are followed too. Following something again updates its reason and end. The user sees it with Undo.",
    {
      automation_id: automationId,
      url: z.string().describe("The link to follow."),
      reason: z
        .string()
        .describe('One line on why, e.g. "feedback on the new checkout flow".'),
      days: z
        .number()
        .int()
        .min(1)
        .max(365)
        .nullable()
        .optional()
        .describe("How long to follow it; 14 when left out, null for no end."),
      feature_terms: z.array(z.string()).max(8).optional(),
    },
    ({ automation_id, url, reason, days, feature_terms }) =>
      attempt(async () => {
        const endsAt =
          days === null ? null : Date.now() + (days ?? 14) * DAY_MS;
        const { change } = await assistantFollow(automation_id, {
          url,
          reason,
          endsAt,
          terms: feature_terms,
        });

        return changeResult(change, { next: CATCH_UP_OFFER });
      }),
  );

  server.tool(
    "unfollow",
    "Stop following something on an automation, by the follow_id get_automation lists under `following`; what was derived from it goes too. The user sees it with Undo.",
    { automation_id: automationId, follow_id: z.string() },
    ({ automation_id, follow_id }) =>
      attempt(() =>
        changeResult(assistantUnfollow(automation_id, follow_id).change),
      ),
  );

  server.tool(
    "set_automation_enabled",
    "Turn an automation on or off. The user sees it with Undo.",
    { automation_id: automationId, enabled: z.boolean() },
    ({ automation_id, enabled }) =>
      attempt(() =>
        changeResult(
          assistantSetAutomationEnabled(automation_id, enabled).change,
        ),
      ),
  );

  server.tool(
    "run_automation",
    "Run an automation now, like Run Now. Can't be undone; the result says whether it started or was skipped, with a `link` to the run.",
    { automation_id: automationId },
    ({ automation_id }) =>
      attempt(() => {
        const { run, change } = assistantRunAutomation(automation_id);

        return changeResult(change, {
          run_id: run.id,
          link: argusLink.run(automation_id, run.id),
          error: run.error,
        });
      }),
  );

  server.tool(
    "delete_automation",
    "Delete an automation with its runs and memory. Needs the user's yes first: call without `confirmation`, ask, then call again. Undo restores it.",
    { automation_id: automationId, confirmation },
    ({ automation_id, confirmation: token }) =>
      attempt(() => {
        const name = requireAutomation(automation_id).name;
        const ask = confirmationNeeded(
          "delete_automation",
          { automation_id },
          token,
          `Delete the automation "${name}"?`,
        );

        return ask ?? changeResult(assistantDeleteAutomation(automation_id));
      }),
  );

  server.tool(
    "move_automation_to_teammate",
    "Move to Teammate: make a standalone automation a job of an existing teammate, or of a new one named after it when `teammate_id` is null. Its memories move with it. Needs the user's yes first: call without `confirmation`, ask, then call again. Undo moves it back.",
    {
      automation_id: automationId,
      teammate_id: teammateId.nullable(),
      confirmation,
    },
    ({ automation_id, teammate_id, confirmation: token }) =>
      attempt(() => {
        const name = requireAutomation(automation_id).name;
        const target = teammate_id
          ? requireTeammate(teammate_id).name
          : "a new teammate";
        const ask = confirmationNeeded(
          "move_automation_to_teammate",
          { automation_id, teammate_id },
          token,
          `Move "${name}" to ${target}? Its memories go with it.`,
        );
        if (ask) {
          return ask;
        }
        const { teammate, change } = assistantMoveAutomation(
          automation_id,
          teammate_id,
        );

        return changeResult(change, {
          teammate_id: teammate.id,
          link: argusLink.teammate(teammate.id),
        });
      }),
  );

  server.tool(
    "create_teammate",
    "Create a teammate. It starts off unless `enabled` is true; `soul` is its standing instructions. Add work with add_teammate_job or move_automation_to_teammate. The user sees it with Undo.",
    { input: CreateTeammateInput },
    ({ input }) =>
      attempt(() => {
        const { teammate, change } = assistantCreateTeammate(input);

        return changeResult(change, {
          teammate_id: teammate.id,
          link: argusLink.teammate(teammate.id),
        });
      }),
  );

  server.tool(
    "update_teammate",
    "Change a teammate: name, handle, tagline, projects (`scope.repo_roots`), autonomy, model and the rest, and its soul. `clear` sets fields back to the app's default. Turn it on or off with set_teammate_enabled. The user sees it with Undo.",
    {
      teammate_id: teammateId,
      patch: UpdateTeammateInput.omit({ enabled: true }).optional(),
      clear: z.array(TeammateClearableField).optional(),
      soul: z.string().optional().describe("Replaces the whole soul."),
    },
    ({ teammate_id, patch, clear, soul }) =>
      attempt(() =>
        changeResult(
          assistantUpdateTeammate(teammate_id, patch ?? {}, clear, soul).change,
        ),
      ),
  );

  server.tool(
    "set_teammate_enabled",
    "Turn a teammate on or off; its jobs follow. The user sees it with Undo, which puts each job back as it was.",
    { teammate_id: teammateId, enabled: z.boolean() },
    ({ teammate_id, enabled }) =>
      attempt(() =>
        changeResult(assistantSetTeammateEnabled(teammate_id, enabled).change),
      ),
  );

  server.tool(
    "delete_teammate",
    "Delete a teammate with its chats and memory. `keep_jobs` leaves its jobs behind as paused standalone automations; otherwise they're deleted too. Needs the user's yes first: call without `confirmation`, ask, then call again. Undo restores it all.",
    { teammate_id: teammateId, keep_jobs: z.boolean(), confirmation },
    ({ teammate_id, keep_jobs, confirmation: token }) =>
      attempt(async () => {
        const name = requireTeammate(teammate_id).name;
        const ask = confirmationNeeded(
          "delete_teammate",
          { teammate_id, keep_jobs },
          token,
          keep_jobs
            ? `Delete the teammate "${name}" and keep its jobs as paused automations?`
            : `Delete the teammate "${name}" and its jobs?`,
        );

        return (
          ask ??
          changeResult(await assistantDeleteTeammate(teammate_id, keep_jobs))
        );
      }),
  );

  server.tool(
    "add_teammate_job",
    "Give a teammate a new job: an automation it owns. Projects, model and runner default to the teammate's. The user sees it with Undo.",
    { teammate_id: teammateId, input: CreateAutomationInput },
    ({ teammate_id, input }) =>
      attempt(() => {
        const { automation, change } = assistantAddJob(teammate_id, input);

        return changeResult(change, {
          automation_id: automation.id,
          link: argusLink.automation(automation.id),
        });
      }),
  );

  server.tool(
    "remove_teammate_job",
    "Take a job off its teammate; it keeps running as a standalone automation. Edit a job with update_automation, delete it with delete_automation. The user sees it with Undo.",
    { automation_id: automationId },
    ({ automation_id }) =>
      attempt(() => changeResult(assistantRemoveJob(automation_id).change)),
  );
}
