/**
 * Teammates and their jobs changed on the assistant's behalf, through the
 * same services the app's commands call, each recorded so it can be undone.
 */

import type { Automation, CreateAutomationInput } from "../automation/models";
import type {
  CreateTeammateInput,
  Teammate,
  UpdateTeammateInput,
} from "../teammate/models";
import type { AssistantChange } from "@argus/remote-protocol";
import { warn } from "@argus/host/logger";
import {
  deleteAutomation,
  listAutomations,
  requireAutomation,
  updateAutomation,
} from "../automation/manager";
import {
  deleteMemory,
  listMemories,
  saveMemory,
} from "../automation/memory/store";
import {
  addDuty,
  createBlankTeammate,
  createTeammateFromTemplate,
  dutiesOf,
  promoteAutomation,
  removeDuty,
  requireTeammate,
  saveTeammateSoul,
  updateTeammate,
} from "../teammate/manager";
import { readSoul } from "../teammate/soul";
import { deleteTeammateWithThreads } from "../teammate/threads";
import {
  automationSummaryDeltas,
  fieldDeltas,
  projectsLabel,
} from "./automations";
import {
  releaseSnapshot,
  restoreTeammateSnapshot,
  snapshotTeammate,
} from "./trash";
import { recordChange } from "./undo";

type Clearable = "autonomy" | "claude_account_id" | "model" | "runner";

const base = { kind: "teammate", scope: null, repo_root: null } as const;

export function assistantCreateTeammate(input: CreateTeammateInput): {
  teammate: Teammate;
  change: AssistantChange;
} {
  const teammate = createBlankTeammate(input);
  const change = recordChange(
    {
      ...base,
      action: "create",
      subject: teammate.name,
      deltas: [
        { key: "handle", after: `@${teammate.handle}` },
        { key: "projects", after: projectsLabel(teammate.scope.repo_roots) },
      ],
    },
    // Jobs added since stay behind as standalone, paused automations.
    () => deleteTeammateWithThreads(teammate.id, true),
  );

  return { teammate, change };
}

/** A gallery template made real, off like the gallery's; Undo deletes it and its jobs. */
export function assistantCreateFromTemplate(
  templateId: string,
  repoRoots: string[],
): { teammate: Teammate; change: AssistantChange } {
  const teammate = createTeammateFromTemplate(templateId, repoRoots);
  const change = recordChange(
    {
      ...base,
      action: "create",
      subject: teammate.name,
      deltas: [
        { key: "handle", after: `@${teammate.handle}` },
        { key: "projects", after: projectsLabel(teammate.scope.repo_roots) },
        { key: "jobs", after: dutiesOf(teammate.id).length },
      ],
    },
    () => deleteTeammateWithThreads(teammate.id, false),
  );

  return { teammate, change };
}

export function assistantUpdateTeammate(
  id: string,
  patch: UpdateTeammateInput,
  clear: Clearable[] = [],
  soul?: string,
): { teammate: Teammate; change: AssistantChange } {
  const before = structuredClone(requireTeammate(id));
  const soulBefore = soul === undefined ? null : readSoul(id);
  const keys = [
    ...new Set([...Object.keys(patch), ...clear]),
  ] as (keyof Teammate)[];
  if (keys.length === 0 && soul === undefined) {
    throw "Nothing to change: pass a patch, clear or soul.";
  }
  const teammate =
    keys.length > 0 ? updateTeammate(id, patch, clear) : requireTeammate(id);
  if (soul !== undefined) {
    saveTeammateSoul(id, soul);
  }
  const deltas = fieldDeltas(
    before as unknown as Record<string, unknown>,
    teammate as unknown as Record<string, unknown>,
    keys,
  );
  if (soul !== undefined && soul !== soulBefore) {
    deltas.push({ key: "soul", after: "Rewritten" });
  }
  const back = Object.fromEntries(keys.map((k) => [k, before[k]]));
  const change = recordChange(
    { ...base, action: "update", subject: teammate.name, deltas },
    () => {
      if (keys.length > 0) {
        updateTeammate(id, back as UpdateTeammateInput);
      }
      if (soulBefore !== null) {
        saveTeammateSoul(id, soulBefore);
      }
    },
  );

  return { teammate, change };
}

/** Its switch is its jobs' switch; Undo puts each job back as it was. */
export function assistantSetTeammateEnabled(
  id: string,
  enabled: boolean,
): { teammate: Teammate; change: AssistantChange } {
  const wasEnabled = requireTeammate(id).enabled;
  const jobs = dutiesOf(id).map((d) => ({ id: d.id, enabled: d.enabled }));
  const teammate = updateTeammate(id, { enabled });
  const change = recordChange(
    {
      ...base,
      action: enabled ? "enable" : "disable",
      subject: teammate.name,
      deltas: [{ key: "enabled", before: wasEnabled, after: enabled }],
    },
    () => {
      updateTeammate(id, { enabled: wasEnabled });
      for (const job of jobs) {
        try {
          updateAutomation(job.id, { enabled: job.enabled });
        } catch (e) {
          warn(`assistant undo: job ${job.id}: ${String(e)}`);
        }
      }
    },
  );

  return { teammate, change };
}

/** Delete it; Undo puts back the same teammate, chats, memory and jobs. */
export async function assistantDeleteTeammate(
  id: string,
  keepJobs: boolean,
): Promise<AssistantChange> {
  const snapshot = snapshotTeammate(id, keepJobs);
  try {
    await deleteTeammateWithThreads(id, keepJobs);
  } catch (e) {
    releaseSnapshot(snapshot);
    throw e;
  }
  const jobs = snapshot.duties.length;

  return recordChange(
    {
      ...base,
      action: "delete",
      subject: snapshot.teammate.name,
      deltas: jobs
        ? [{ key: "jobs", after: keepJobs ? "Kept, paused" : "Deleted" }]
        : [],
    },
    () => restoreTeammateSnapshot(snapshot),
    () => releaseSnapshot(snapshot),
  );
}

export function assistantAddJob(
  teammateId: string,
  input: CreateAutomationInput,
): { automation: Automation; change: AssistantChange } {
  const teammate = requireTeammate(teammateId);
  const automation = addDuty(teammateId, input);
  const change = recordChange(
    {
      ...base,
      action: "add_job",
      subject: teammate.name,
      deltas: [
        { key: "job", after: automation.name },
        ...automationSummaryDeltas(automation),
      ],
    },
    () => deleteAutomation(automation.id),
  );

  return { automation, change };
}

/** Detach a job, like the app's Remove; it keeps running on its own. */
export function assistantRemoveJob(automationId: string): {
  automation: Automation;
  change: AssistantChange;
} {
  const teammateId = requireAutomation(automationId).teammate_id;
  if (!teammateId) {
    throw "That automation isn't a teammate's job.";
  }
  const teammate = requireTeammate(teammateId);
  const automation = removeDuty(automationId);
  const change = recordChange(
    {
      ...base,
      action: "remove_job",
      subject: teammate.name,
      deltas: [{ key: "job", after: automation.name }],
    },
    () => {
      promoteAutomation(automationId, teammateId);
    },
  );

  return { automation, change };
}

/**
 * Move to Teammate: an existing one, or a new one named after it, its
 * memories joining the teammate's. Undo takes it and its memories back out.
 */
export function assistantMoveAutomation(
  automationId: string,
  teammateId: string | null,
): { teammate: Teammate; change: AssistantChange } {
  const automation = listAutomations().find((a) => a.id === automationId);
  if (!automation) {
    throw `Automation not found: ${automationId}`;
  }
  const own = { kind: "automation", id: automationId } as const;
  const memories = listMemories(own);
  const heldBefore = teammateId
    ? new Set(
        listMemories({ kind: "teammate", id: teammateId }).map((m) => m.name),
      )
    : new Set<string>();
  const teammate = promoteAutomation(automationId, teammateId);
  const shared = { kind: "teammate", id: teammate.id } as const;
  const moved = listMemories(shared)
    .map((m) => m.name)
    .filter((name) => !heldBefore.has(name));
  const change = recordChange(
    {
      kind: "automation",
      action: "move",
      scope: null,
      repo_root: null,
      subject: automation.name,
      deltas: [
        {
          key: "teammate",
          after: teammateId ? teammate.name : `${teammate.name} (new)`,
        },
      ],
    },
    async () => {
      removeDuty(automationId);
      for (const memory of memories) {
        saveMemory(own, memory);
      }
      for (const name of moved) {
        deleteMemory(shared, name);
      }
      if (!teammateId && dutiesOf(teammate.id).length === 0) {
        await deleteTeammateWithThreads(teammate.id, true);
      }
    },
  );

  return { teammate, change };
}
