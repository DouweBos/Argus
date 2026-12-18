/**
 * The assistant's tools for blueprints: review them against their reference
 * projects and keep them up to date, each change with a card and Undo.
 * Deletes and new projects wait for the user's yes in the chat.
 */

import {
  CreateBlueprintInput,
  UpdateBlueprintInput,
} from "@argus/remote-protocol";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { argusLink } from "../../lib/argusLink";
import {
  assistantCreateBlueprint,
  assistantCreateProject,
  assistantDeleteBlueprint,
  assistantReviseBlueprint,
  assistantUpdateBlueprint,
  blueprintDetail,
  blueprintOverview,
} from "../assistant/blueprints";
import { confirmationNeeded } from "../assistant/confirm";
import { changeResult } from "../assistant/undo";
import { draftBlueprintFromProjects } from "../blueprint/draft";
import { requireBlueprint } from "../blueprint/manager";
import { attempt, json } from "./assistantToolKit";

const blueprintId = z
  .string()
  .describe("The blueprint's id, from list_blueprints.");
const confirmation = z
  .string()
  .optional()
  .describe(
    "Leave out at first. The first call tells you what to ask the user and gives the code to pass once they say yes.",
  );

export function registerAssistantBlueprintTools(server: McpServer): void {
  server.tool(
    "list_blueprints",
    "Every blueprint (a recipe for new projects): summary, reference projects, scaffold, when it last changed and how the last project made from it went.",
    {},
    () => attempt(() => json(blueprintOverview())),
  );

  server.tool(
    "get_blueprint",
    "One blueprint in full: instructions, GitHub defaults, agent, the projects made from it, and for each reference project whether it still exists and how many commits it has had since the blueprint last changed — the place to start a review.",
    {
      blueprint_id: blueprintId,
      runs: z.number().int().min(1).max(50).optional(),
    },
    ({ blueprint_id, runs }) =>
      attempt(async () => json(await blueprintDetail(blueprint_id, runs))),
  );

  server.tool(
    "draft_blueprint",
    "Have Claude read existing projects and draft a blueprint from them. Takes a few minutes. Nothing is saved: show the user the draft, then create_blueprint with it.",
    {
      paths: z
        .array(z.string())
        .min(1)
        .describe("Project paths, from list_projects."),
    },
    ({ paths }) =>
      attempt(async () => json(await draftBlueprintFromProjects(paths))),
  );

  server.tool(
    "create_blueprint",
    "Create a blueprint. `instructions` is markdown with {{name}}, {{description}}, {{repo}} and {{path}} filled in; `copy_project_settings_from` must be one of the references. The user sees it with Undo.",
    { input: CreateBlueprintInput },
    ({ input }) =>
      attempt(() => {
        const { blueprint, change } = assistantCreateBlueprint(input);

        return changeResult(change, {
          blueprint_id: blueprint.id,
          link: argusLink.blueprint(blueprint.id),
        });
      }),
  );

  server.tool(
    "update_blueprint",
    "Change a blueprint's fields: name, summary, folder, references, scaffold, GitHub defaults, instructions, agent. Only the keys you pass change; objects and lists are replaced whole. The user sees it with Undo.",
    { blueprint_id: blueprintId, patch: UpdateBlueprintInput },
    ({ blueprint_id, patch }) =>
      attempt(() =>
        changeResult(assistantUpdateBlueprint(blueprint_id, patch).change),
      ),
  );

  server.tool(
    "revise_blueprint",
    'Rewrite a blueprint\'s instructions to a note (e.g. "the references moved to pnpm 12 and Vite 7"): Claude re-reads its reference projects to get the facts right, then the new instructions are saved. Takes a few minutes. The user sees it with Undo.',
    {
      blueprint_id: blueprintId,
      note: z.string().describe("What to change, in plain words."),
    },
    ({ blueprint_id, note }) =>
      attempt(async () =>
        changeResult(
          (await assistantReviseBlueprint(blueprint_id, note)).change,
        ),
      ),
  );

  server.tool(
    "delete_blueprint",
    "Delete a blueprint; projects made from it are kept. Needs the user's yes first: call without `confirmation`, ask, then call again. Undo restores it.",
    { blueprint_id: blueprintId, confirmation },
    ({ blueprint_id, confirmation: token }) =>
      attempt(() => {
        const name = requireBlueprint(blueprint_id).name;
        const ask = confirmationNeeded(
          "delete_blueprint",
          { blueprint_id },
          token,
          `Delete the blueprint "${name}"?`,
        );

        return ask ?? changeResult(assistantDeleteBlueprint(blueprint_id));
      }),
  );

  server.tool(
    "create_project_from_blueprint",
    "Start a new project from a blueprint, like New Project: creates its folder, a GitHub repository when the blueprint says so, adds the project and starts its agent. Can't be undone. Needs the user's yes first: call without `confirmation`, ask, then call again.",
    {
      blueprint_id: blueprintId,
      name: z.string().describe("The project's folder and repository name."),
      description: z.string().describe("What the project is, for its agent."),
      confirmation,
    },
    ({ blueprint_id, name, description, confirmation: token }) =>
      attempt(async () => {
        const blueprint = requireBlueprint(blueprint_id);
        const ask = confirmationNeeded(
          "create_project_from_blueprint",
          { blueprint_id, name, description },
          token,
          `Create the project "${name}" from "${blueprint.name}"${blueprint.github.enabled ? `, with a ${blueprint.github.visibility} GitHub repository` : ""}, and start its agent?`,
        );
        if (ask) {
          return ask;
        }
        const { run, change } = await assistantCreateProject(
          blueprint_id,
          name,
          description,
        );

        return changeResult(change, {
          run_id: run.id,
          link: argusLink.blueprint(blueprint_id),
        });
      }),
  );
}
