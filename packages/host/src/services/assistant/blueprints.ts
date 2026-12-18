/**
 * Blueprints as the assistant reads and changes them, through the same
 * services the app's commands call, each change recorded so its card can undo it.
 */

import type {
  AssistantChange,
  Blueprint,
  BlueprintRun,
  BlueprintScaffold,
  CreateBlueprintInput,
  UpdateBlueprintInput,
} from "@argus/remote-protocol";
import fs from "node:fs";
import path from "node:path";
import { argusLink } from "../../lib/argusLink";
import { runGit } from "../blueprint/gh";
import {
  createBlueprint,
  deleteBlueprint,
  listBlueprintRuns,
  listBlueprints,
  requireBlueprint,
  restoreBlueprint,
  updateBlueprint,
} from "../blueprint/manager";
import { expandHome } from "../blueprint/paths";
import { reviseBlueprintInstructions } from "../blueprint/revise";
import { fieldDeltas } from "./automations";
import { recordChange } from "./undo";

const iso = (ms: number | null | undefined) =>
  ms ? new Date(ms).toISOString() : null;

function scaffoldLabel(scaffold: BlueprintScaffold): string {
  return scaffold.kind === "github_template"
    ? `GitHub template ${scaffold.repo}`
    : "Empty";
}

function runLine(run: BlueprintRun) {
  return {
    id: run.id,
    project_name: run.project_name,
    repo_root: run.repo_root,
    repo_url: run.repo_url,
    status: run.status,
    failed_step: run.steps.find((s) => s.status === "failed") ?? null,
    session_link: run.session_id ? argusLink.session(run.session_id) : null,
    started_at: iso(run.started_at),
  };
}

function blueprintLine(blueprint: Blueprint) {
  const runs = listBlueprintRuns(blueprint.id);

  return {
    id: blueprint.id,
    name: blueprint.name,
    link: argusLink.blueprint(blueprint.id),
    summary: blueprint.summary,
    parent_dir: blueprint.parent_dir,
    references: blueprint.references.map((r) => r.path),
    scaffold: scaffoldLabel(blueprint.scaffold),
    updated_at: iso(blueprint.updated_at),
    projects_made: runs.length,
    last_run: runs[0] ? runLine(runs[0]) : null,
  };
}

export function blueprintOverview() {
  return listBlueprints().map(blueprintLine);
}

/** How far a reference has moved on since the blueprint was last saved. */
async function referenceHealth(refPath: string, since: number) {
  const dir = expandHome(refPath);
  if (!fs.existsSync(dir)) {
    return { exists: false, commits_since_update: null, last_commit_at: null };
  }
  try {
    const [count, last] = await Promise.all([
      runGit(
        ["rev-list", "--count", `--since=${Math.floor(since / 1000)}`, "HEAD"],
        dir,
      ),
      runGit(["log", "-1", "--format=%ct"], dir),
    ]);

    return {
      exists: true,
      commits_since_update: Number(count) || 0,
      last_commit_at: last ? iso(Number(last) * 1000) : null,
    };
  } catch {
    return { exists: true, commits_since_update: null, last_commit_at: null };
  }
}

/** One blueprint in full: its references' drift and the projects made from it. */
export async function blueprintDetail(id: string, runs = 10) {
  const blueprint = listBlueprints().find((b) => b.id === id);
  if (!blueprint) {
    throw `Blueprint not found: ${id}. Use list_blueprints for the ids.`;
  }
  const references = await Promise.all(
    blueprint.references.map(async (r) => ({
      ...r,
      ...(await referenceHealth(r.path, blueprint.updated_at)),
    })),
  );

  return {
    ...blueprintLine(blueprint),
    references,
    scaffold: blueprint.scaffold,
    github: blueprint.github,
    copy_project_settings_from: blueprint.copy_project_settings_from,
    instructions: blueprint.instructions,
    agent: blueprint.agent,
    recent_runs: listBlueprintRuns(id).slice(0, runs).map(runLine),
  };
}

function change(
  action: AssistantChange["action"],
  subject: string,
  deltas: AssistantChange["deltas"],
  revert?: () => void,
): AssistantChange {
  return recordChange(
    {
      kind: "blueprint",
      action,
      scope: null,
      repo_root: null,
      subject,
      deltas,
    },
    revert,
  );
}

const PROSE = new Set(["instructions", "summary"]);

/** Card rows read as words: references by folder, objects by what they say. */
function displayFields(blueprint: Blueprint): Record<string, unknown> {
  return {
    ...blueprint,
    references:
      blueprint.references.map((r) => path.basename(r.path)).join(", ") ||
      "None",
    scaffold: scaffoldLabel(blueprint.scaffold),
    github: blueprint.github.enabled
      ? `${blueprint.github.visibility}${blueprint.github.owner ? ` under ${blueprint.github.owner}` : ""}`
      : "Off",
    agent:
      [
        blueprint.agent.runner,
        blueprint.agent.model,
        blueprint.agent.permission_mode,
      ]
        .filter(Boolean)
        .join(", ") || "Default",
  };
}

function blueprintDeltas(before: Blueprint, after: Blueprint, keys: string[]) {
  const rows = fieldDeltas(displayFields(before), displayFields(after), keys);

  // fieldDeltas only knows automation prose; a blueprint's is its own.
  return rows.map((row) =>
    PROSE.has(row.key) &&
    [row.before, row.after].some((v) => typeof v === "string" && v.length > 40)
      ? { key: row.key, after: "Rewritten" }
      : row,
  );
}

export function assistantCreateBlueprint(input: CreateBlueprintInput) {
  const blueprint = createBlueprint(input);

  return {
    blueprint,
    change: change(
      "create",
      blueprint.name,
      [
        { key: "references", after: displayFields(blueprint).references },
        { key: "folder", after: blueprint.parent_dir },
      ],
      () => deleteBlueprint(blueprint.id),
    ),
  };
}

export function assistantUpdateBlueprint(
  id: string,
  patch: UpdateBlueprintInput,
) {
  const before = requireBlueprint(id);
  const keys = Object.keys(patch).filter(
    (k) => patch[k as keyof UpdateBlueprintInput] !== undefined,
  );
  if (keys.length === 0) {
    throw "Nothing to change: the patch is empty.";
  }
  const blueprint = updateBlueprint(id, patch);
  const back = Object.fromEntries(
    keys.map((k) => [k, before[k as keyof Blueprint]]),
  ) as UpdateBlueprintInput;

  return {
    blueprint,
    change: change(
      "update",
      blueprint.name,
      blueprintDeltas(before, blueprint, keys),
      () => {
        updateBlueprint(id, back);
      },
    ),
  };
}

/** Claude rewrites the instructions to the note, reading the references; saved with Undo. */
export async function assistantReviseBlueprint(id: string, note: string) {
  const before = requireBlueprint(id);
  const { instructions } = await reviseBlueprintInstructions({
    instructions: before.instructions,
    note,
    name: before.name,
    references: before.references.map((r) => expandHome(r.path)),
  });

  return assistantUpdateBlueprint(id, { instructions });
}

/** Delete it; Undo puts back the same blueprint. Projects made from it keep their records. */
export function assistantDeleteBlueprint(id: string): AssistantChange {
  const snapshot = requireBlueprint(id);
  deleteBlueprint(id);

  return change(
    "delete",
    snapshot.name,
    [{ key: "references", after: displayFields(snapshot).references }],
    () => restoreBlueprint(snapshot),
  );
}

/** Start a project from it, like New Project; it can't be taken back. */
export async function assistantCreateProject(
  id: string,
  name: string,
  description: string,
) {
  const blueprint = requireBlueprint(id);
  // Lazy: creating a project starts an agent, and agentService reaches back to the assistant's tools.
  const { createProjectFromBlueprint } = await import("../blueprint/create");
  const run = await createProjectFromBlueprint({
    blueprintId: id,
    name,
    description,
  });

  return {
    run,
    change: change("run", blueprint.name, [
      { key: "project", after: run.project_name },
      { key: "folder", after: run.repo_root },
    ]),
  };
}
