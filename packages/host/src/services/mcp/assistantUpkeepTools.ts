/**
 * The assistant's tools for what a teammate or automation keeps between runs:
 * memories, follow ends, gallery templates, and the changes a teammate holds
 * for its owner. The assistant always acts as the owner.
 */

import { SaveAutomationMemoryInput } from "@argus/remote-protocol";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { argusLink } from "../../lib/argusLink";
import { catchUpWithLine } from "../assistant/catchUp";
import { assistantExtendFollow } from "../assistant/follows";
import {
  assistantDeleteMemory,
  assistantListMemories,
  assistantSaveMemory,
} from "../assistant/memories";
import { assistantCreateFromTemplate } from "../assistant/teammates";
import { changeResult } from "../assistant/undo";
import {
  acceptPendingChange,
  declinePendingChange,
  listPendingChanges,
} from "../teammate/selfChange";
import { TEAMMATE_TEMPLATES } from "../teammate/templates";
import { attempt, json } from "./assistantToolKit";

const DAY_MS = 24 * 60 * 60_000;

const whose = {
  automation_id: z
    .string()
    .optional()
    .describe(
      "A standalone automation's id. A teammate's job reads and writes its teammate's memory.",
    ),
  teammate_id: z
    .string()
    .optional()
    .describe("A teammate's id; its jobs and chats share one memory."),
};

export function registerAssistantUpkeepTools(server: McpServer): void {
  server.tool(
    "list_memories",
    "What an automation or teammate remembers between runs: each memory's name, type, description and body.",
    whose,
    ({ automation_id, teammate_id }) =>
      attempt(() =>
        json(
          assistantListMemories({
            automationId: automation_id,
            teammateId: teammate_id,
          }),
        ),
      ),
  );

  server.tool(
    "save_memory",
    "Add or rewrite one of an automation's or teammate's memories; `name` is a kebab-case slug, `previous_name` renames one. The user sees it with Undo.",
    { ...whose, input: SaveAutomationMemoryInput },
    ({ automation_id, teammate_id, input }) =>
      attempt(() =>
        changeResult(
          assistantSaveMemory(
            { automationId: automation_id, teammateId: teammate_id },
            input,
          ).change,
        ),
      ),
  );

  server.tool(
    "delete_memory",
    "Forget one of an automation's or teammate's memories, by name. The user sees it with Undo.",
    { ...whose, name: z.string() },
    ({ automation_id, teammate_id, name }) =>
      attempt(() =>
        changeResult(
          assistantDeleteMemory(
            { automationId: automation_id, teammateId: teammate_id },
            name,
          ),
        ),
      ),
  );

  server.tool(
    "extend_follow",
    "Change when a follow ends, by the follow_id get_automation lists under `following`; what came with it ends with it. An ended follow comes back. The user sees it with Undo.",
    {
      automation_id: z.string(),
      follow_id: z.string(),
      days: z
        .number()
        .int()
        .min(1)
        .max(365)
        .nullable()
        .describe("Days from now, or null for no end."),
    },
    ({ automation_id, follow_id, days }) =>
      attempt(() =>
        changeResult(
          assistantExtendFollow(
            automation_id,
            follow_id,
            days === null ? null : Date.now() + days * DAY_MS,
          ).change,
        ),
      ),
  );

  server.tool(
    "catch_up",
    "Look back at what already happened on items just followed: one run of that automation or teammate job, handed everything up to now on them, kept inside Argus like every followed run. Pass the change_id `follow` returned; for an older follow, the automation_id and its follow_ids. Only when the user said yes. Can't be undone; the result links to the run.",
    {
      change_id: z.string().optional(),
      automation_id: z.string().optional(),
      follow_ids: z.array(z.string()).optional(),
    },
    ({ change_id, automation_id, follow_ids }) =>
      attempt(async () => {
        const { change, run } = await catchUpWithLine(
          {
            changeId: change_id,
            automationId: automation_id,
            followIds: follow_ids,
          },
          "assistant",
        );

        return changeResult(change, {
          run_id: run.id,
          link: argusLink.run(run.automation_id, run.id),
          error: run.error,
        });
      }),
  );

  server.tool(
    "list_teammate_templates",
    "The teammate gallery: each template's id, name, tagline, what it needs connected and its jobs.",
    {},
    () =>
      attempt(() =>
        json(
          TEAMMATE_TEMPLATES.map((t) => ({
            template_id: t.id,
            name: t.name,
            tagline: t.tagline,
            requires: t.requires,
            jobs: t.duties.map((d) => d.name),
          })),
        ),
      ),
  );

  server.tool(
    "create_teammate_from_template",
    "Hire a teammate from the gallery, like picking it in New Teammate: its soul and jobs come with it. It starts off; turn it on with set_teammate_enabled. The user sees it with Undo.",
    {
      template_id: z.string().describe("From list_teammate_templates."),
      repo_roots: z
        .array(z.string())
        .describe("The projects it works in, as list_projects names them."),
    },
    ({ template_id, repo_roots }) =>
      attempt(() => {
        const { teammate, change } = assistantCreateFromTemplate(
          template_id,
          repo_roots,
        );

        return changeResult(change, {
          teammate_id: teammate.id,
          link: argusLink.teammate(teammate.id),
        });
      }),
  );

  server.tool(
    "list_pending_teammate_changes",
    "Changes someone other than the owner asked a teammate to make to itself (follows, duties, soul, a catch-up), waiting for the owner's yes.",
    { teammate_id: z.string().optional() },
    ({ teammate_id }) => attempt(() => json(listPendingChanges(teammate_id))),
  );

  server.tool(
    "accept_teammate_change",
    "Apply a pending teammate change as its owner, once the user said yes. The user sees it with Undo when it can be taken back.",
    { teammate_id: z.string(), pending_id: z.string() },
    ({ teammate_id, pending_id }) =>
      attempt(async () => {
        const done = await acceptPendingChange(teammate_id, pending_id, true);

        return changeResult(done.change);
      }),
  );

  server.tool(
    "decline_teammate_change",
    "Drop a pending teammate change without applying it, once the user said no.",
    { pending_id: z.string() },
    ({ pending_id }) =>
      attempt(() => json({ declined: declinePendingChange(pending_id) })),
  );
}
