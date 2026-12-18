/**
 * What the assistant changed in this chat, so each change card can undo it.
 * In memory: a change from before a restart is history, not something to undo.
 */

import type { AssistantChange } from "@argus/remote-protocol";
import crypto from "node:crypto";
import { capture as telemetryCapture } from "../telemetry/telemetry";

const MAX_CHANGES = 100;

interface Entry {
  change: AssistantChange;
  /** Puts it back; absent when it can't be. */
  revert?: () => Promise<void> | void;
  /** Frees what the undo was holding on to, like a deleted item's files. */
  release?: () => void;
  /** A project agent's change outlives the Assistant's chat. */
  by: ChangeAuthor;
}

export type ChangeAuthor = "agent" | "assistant";

const entries: Entry[] = [];

export type NewChange = Omit<
  AssistantChange,
  "at" | "id" | "undoable" | "undone"
>;

/** Record a change; `revert` makes it undoable. */
export function recordChange(
  fields: NewChange,
  revert?: () => Promise<void> | void,
  release?: () => void,
  by: ChangeAuthor = "assistant",
): AssistantChange {
  const change: AssistantChange = {
    ...fields,
    id: crypto.randomUUID(),
    undoable: revert !== undefined,
    undone: false,
    at: Date.now(),
  };
  entries.unshift({ change, revert, release, by });
  for (const dropped of entries.splice(MAX_CHANGES)) {
    dropped.release?.();
  }
  if (by === "agent") {
    telemetryCapture("agent_project_settings_changed", {
      key_count: change.deltas.length,
    });
  } else {
    telemetryCapture("assistant_setting_changed", {
      kind: change.kind,
      action: change.action,
      scope: change.scope ?? "none",
      key_count: change.deltas.length,
    });
  }

  return { ...change };
}

export function findChange(id: string): AssistantChange | null {
  const entry = entries.find((e) => e.change.id === id);

  return entry ? { ...entry.change } : null;
}

/** Put back what a change replaced. Undoing twice is a no-op. */
export async function undoChange(id: string): Promise<AssistantChange> {
  const entry = entries.find((e) => e.change.id === id);
  if (!entry) {
    throw "That change is no longer in this chat, so it can't be undone here.";
  }
  if (!entry.revert) {
    throw "That change can't be undone.";
  }
  if (!entry.change.undone) {
    await entry.revert();
    entry.change.undone = true;
    entry.release?.();
    if (entry.by === "agent") {
      telemetryCapture("agent_project_settings_undone", {
        key_count: entry.change.deltas.length,
      });
    } else {
      telemetryCapture("assistant_setting_undone", {
        kind: entry.change.kind,
        action: entry.change.action,
        scope: entry.change.scope ?? "none",
      });
    }
  }

  return { ...entry.change };
}

/** The catch-up run a follow's change started, so its button becomes a link. */
export function noteCatchUpRun(id: string, runId: string): AssistantChange {
  const entry = entries.find((e) => e.change.id === id);
  if (!entry?.change.catch_up) {
    throw "That follow is no longer in this chat, so it can't catch up from here.";
  }
  entry.change.catch_up = { ...entry.change.catch_up, run_id: runId };

  return { ...entry.change };
}

/** Newest first. */
export function listChanges(): AssistantChange[] {
  return entries.map((e) => ({ ...e.change }));
}

/** The Assistant's chat starts over; project agents' changes stay undoable. */
export function clearChanges(): void {
  const kept = entries.filter((e) => e.by === "agent");
  for (const entry of entries.splice(0)) {
    if (entry.by !== "agent") {
      entry.release?.();
    }
  }
  entries.push(...kept);
}

/** What a change tool returns, and what each client's change card reads. */
export function changeResult(
  change: AssistantChange,
  extra: Record<string, unknown> = {},
): string {
  return JSON.stringify({
    change_id: change.id,
    kind: change.kind,
    action: change.action,
    subject: change.subject,
    scope: change.scope,
    repo_root: change.repo_root,
    deltas: change.deltas,
    ...(change.line && { line: change.line }),
    ...(change.catch_up && { catch_up: change.catch_up }),
    undoable: change.undoable,
    ...extra,
  });
}
