/**
 * What a delete removes, kept so the change card's Undo puts back the same
 * automation or teammate: its record, history, proposals, threads and files.
 * Held only while its change can still be undone.
 */

import type { Automation, AutomationRun } from "../automation/models";
import type { Proposal } from "../automation/proposals/models";
import type { Teammate } from "../teammate/models";
import type { StoredThread } from "../teammate/threads";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { warn } from "@argus/host/logger";
import { argusHomeDir } from "../../lib/argusHome";
import {
  listAutomationRuns,
  requireAutomation,
  restoreAutomation,
  updateAutomation,
} from "../automation/manager";
import { automationMemoryDir, automationRunsDir } from "../automation/paths";
import {
  listProposals,
  restoreProposals,
} from "../automation/proposals/manager";
import {
  dutiesOf,
  promoteAutomation,
  requireTeammate,
  restoreTeammate,
} from "../teammate/manager";
import { teammateDir } from "../teammate/paths";
import { restoreThreads, storedThreadsOf } from "../teammate/threads";

function trashRoot(): string {
  return path.join(argusHomeDir(), "assistant", "trash");
}

let swept = false;

/** A folder of its own; a previous host's leftovers can't be undone, so go. */
function freshDir(): string {
  if (!swept) {
    fs.rmSync(trashRoot(), { force: true, recursive: true });
    swept = true;
  }
  const dir = path.join(trashRoot(), crypto.randomUUID());
  fs.mkdirSync(dir, { recursive: true });

  return dir;
}

function stash(from: string, to: string): void {
  if (fs.existsSync(from)) {
    fs.cpSync(from, to, { recursive: true });
  }
}

function unstash(from: string, to: string): void {
  if (fs.existsSync(from)) {
    fs.rmSync(to, { force: true, recursive: true });
    fs.cpSync(from, to, { recursive: true });
  }
}

export interface AutomationSnapshot {
  automation: Automation;
  runs: AutomationRun[];
  proposals: Proposal[];
  dir: string;
}

/** Everything `deleteAutomation` would remove; take it just before. */
export function snapshotAutomation(id: string): AutomationSnapshot {
  const automation = structuredClone(requireAutomation(id));
  const dir = freshDir();
  stash(automationRunsDir(id), path.join(dir, "runs"));
  stash(automationMemoryDir(id), path.join(dir, "memory"));

  return {
    automation,
    runs: listAutomationRuns(id),
    proposals: listProposals({ automationId: id }),
    dir,
  };
}

export function restoreAutomationSnapshot(snapshot: AutomationSnapshot): void {
  const { id } = snapshot.automation;
  unstash(path.join(snapshot.dir, "runs"), automationRunsDir(id));
  unstash(path.join(snapshot.dir, "memory"), automationMemoryDir(id));
  restoreAutomation(snapshot.automation, snapshot.runs);
  restoreProposals(snapshot.proposals);
}

export interface TeammateSnapshot {
  teammate: Teammate;
  threads: StoredThread[];
  /** Each duty as it was; with its own snapshot when the delete removes it. */
  duties: { automation: Automation; snapshot: AutomationSnapshot | null }[];
  dir: string;
}

/** Everything deleting the teammate would remove; take it just before. */
export function snapshotTeammate(
  id: string,
  keepDuties: boolean,
): TeammateSnapshot {
  const teammate = structuredClone(requireTeammate(id));
  const dir = freshDir();
  stash(teammateDir(id), path.join(dir, "teammate"));

  return {
    teammate,
    threads: storedThreadsOf(id),
    duties: dutiesOf(id).map((automation) => ({
      automation,
      snapshot: keepDuties ? null : snapshotAutomation(automation.id),
    })),
    dir,
  };
}

export function restoreTeammateSnapshot(snapshot: TeammateSnapshot): void {
  const { id } = snapshot.teammate;
  unstash(path.join(snapshot.dir, "teammate"), teammateDir(id));
  restoreTeammate(snapshot.teammate);
  restoreThreads(snapshot.threads);
  for (const duty of snapshot.duties) {
    try {
      if (duty.snapshot) {
        restoreAutomationSnapshot(duty.snapshot);
      } else {
        // Kept duties were detached and paused: take them back as they were.
        promoteAutomation(duty.automation.id, id);
        updateAutomation(duty.automation.id, {
          enabled: duty.automation.enabled,
        });
      }
    } catch (e) {
      warn(`assistant undo: duty ${duty.automation.id}: ${String(e)}`);
    }
  }
}

export function releaseSnapshot(
  snapshot: AutomationSnapshot | TeammateSnapshot,
): void {
  fs.rmSync(snapshot.dir, { force: true, recursive: true });
  if ("duties" in snapshot) {
    for (const duty of snapshot.duties) {
      if (duty.snapshot) {
        releaseSnapshot(duty.snapshot);
      }
    }
  }
}
