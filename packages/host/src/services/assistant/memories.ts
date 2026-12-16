/**
 * An automation's or teammate's memories, changed on the user's behalf by the
 * assistant through the same store the Memory editor uses, recorded for Undo.
 */

import type {
  AutomationMemory,
  MemoryOwner,
  SaveMemoryInput,
} from "../automation/models";
import type { AssistantChange } from "@argus/remote-protocol";
import { requireAutomation } from "../automation/manager";
import { memoryOwnerForAutomation } from "../automation/memory/owner";
import {
  deleteMemory,
  getMemory,
  listMemories,
  saveMemory,
} from "../automation/memory/store";
import { requireTeammate } from "../teammate/manager";
import { recordChange } from "./undo";

export interface MemoryTarget {
  automationId?: string;
  teammateId?: string;
}

/** Whose memory: a teammate's (its jobs share it), or a standalone automation's. */
function resolve(target: MemoryTarget): {
  owner: MemoryOwner;
  kind: "automation" | "teammate";
  subject: string;
} {
  if (target.teammateId) {
    const teammate = requireTeammate(target.teammateId);

    return {
      owner: { kind: "teammate", id: teammate.id },
      kind: "teammate",
      subject: teammate.name,
    };
  }
  if (!target.automationId) {
    throw "Pass an automation_id or a teammate_id.";
  }
  const automation = requireAutomation(target.automationId);
  const owner = memoryOwnerForAutomation(automation);

  return owner.kind === "teammate"
    ? {
        owner,
        kind: "teammate",
        subject: requireTeammate(owner.id).name,
      }
    : { owner, kind: "automation", subject: automation.name };
}

export function assistantListMemories(
  target: MemoryTarget,
): AutomationMemory[] {
  return listMemories(resolve(target).owner);
}

function toInput(memory: AutomationMemory): SaveMemoryInput {
  return {
    name: memory.name,
    description: memory.description,
    type: memory.type,
    body: memory.body,
  };
}

export function assistantSaveMemory(
  target: MemoryTarget,
  input: SaveMemoryInput,
): { memory: AutomationMemory; change: AssistantChange } {
  const { owner, kind, subject } = resolve(target);
  const previousName = input.previous_name?.trim() || input.name.trim();
  const before = getMemory(owner, previousName);
  const memory = saveMemory(owner, input);
  const change = recordChange(
    {
      kind,
      action: "update",
      scope: null,
      repo_root: null,
      subject,
      deltas: [
        {
          key: "memory",
          ...(before && { before: before.name }),
          after: memory.name,
        },
      ],
    },
    () => {
      if (memory.name !== before?.name) {
        deleteMemory(owner, memory.name);
      }
      if (before) {
        saveMemory(owner, toInput(before));
      }
    },
  );

  return { memory, change };
}

export function assistantDeleteMemory(
  target: MemoryTarget,
  name: string,
): AssistantChange {
  const { owner, kind, subject } = resolve(target);
  const before = getMemory(owner, name);
  if (!before) {
    throw `No memory named "${name}".`;
  }
  deleteMemory(owner, name);

  return recordChange(
    {
      kind,
      action: "update",
      scope: null,
      repo_root: null,
      subject,
      deltas: [{ key: "memory", before: name }],
    },
    () => {
      saveMemory(owner, toInput(before));
    },
  );
}
