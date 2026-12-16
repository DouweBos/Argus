/**
 * Catch up on a follow request, from its line's button or from a teammate's or
 * the assistant's tool. One offer per request: once its run started, asking
 * again points at that run.
 */

import type { AutomationRun } from "../automation/models";
import type { AssistantChange } from "@argus/remote-protocol";
import {
  type CatchUpBy,
  type CatchUpSurface,
  catchUpFollows,
} from "../automation/catchUp";
import { followsOf } from "../automation/followList";
import { getAutomationRun, requireAutomation } from "../automation/manager";
import { requireTeammate } from "../teammate/manager";
import { findChange, noteCatchUpRun, recordChange } from "./undo";

/** What a follow's tool result tells the teammate or the assistant to say. */
export const CATCH_UP_OFFER =
  'Offer a look back in your reply, in your own words: "Want me to look for feedback so far?" Only on a yes, call `catch_up` with this change_id. Never start it on your own.';

export interface CatchUpTarget {
  /** A follow change's id, from its tool result. */
  changeId?: string | null;
  /** Or the items themselves, for a follow made before this chat. */
  automationId?: string | null;
  followIds?: string[] | null;
}

function resolveTarget(target: CatchUpTarget): {
  automationId: string;
  followIds: string[];
  change: AssistantChange | null;
} {
  if (target.changeId) {
    const change = findChange(target.changeId);
    if (!change?.catch_up) {
      throw "That follow is no longer in this chat; pass its automation and follow ids instead.";
    }

    return {
      automationId: change.catch_up.automation_id,
      followIds: change.catch_up.follow_ids,
      change,
    };
  }
  if (!target.automationId || !target.followIds?.length) {
    throw "Pass the follow's change_id, or its automation and follow ids.";
  }

  return {
    automationId: target.automationId,
    followIds: target.followIds,
    change: null,
  };
}

function titleOf(automationId: string, followIds: string[]): string {
  const titles = followsOf(requireAutomation(automationId))
    .filter((f) => followIds.includes(f.id) && f.parent_id === null)
    .map((f) => f.title);

  return titles.length === 1
    ? titles[0]!
    : `${titles.length || followIds.length} followed items`;
}

async function start(
  target: CatchUpTarget,
  by: CatchUpBy,
  surface: CatchUpSurface,
): Promise<{
  automationId: string;
  followIds: string[];
  change: AssistantChange | null;
  run: AutomationRun;
}> {
  const resolved = resolveTarget(target);
  const existing = resolved.change?.catch_up?.run_id;
  const started = existing ? getAutomationRun(existing) : null;
  if (started) {
    return { ...resolved, run: started };
  }
  const run = await catchUpFollows(resolved.automationId, resolved.followIds, {
    by,
    surface,
  });
  const change = resolved.change
    ? noteCatchUpRun(resolved.change.id, run.id)
    : null;

  return { ...resolved, change, run };
}

/** The follow line's Catch up button: the line becomes a link to the run. */
export async function catchUpFromLine(
  changeId: string,
): Promise<AssistantChange> {
  const { change } = await start({ changeId }, "user", "follow_line");

  return change!;
}

/**
 * A teammate's or the assistant's catch-up: its own line, carrying the run.
 * `teammateId` limits it to that teammate's own duties.
 */
export async function catchUpWithLine(
  target: CatchUpTarget,
  by: Exclude<CatchUpBy, "user">,
  teammateId: string | null = null,
): Promise<{ change: AssistantChange; line: string; run: AutomationRun }> {
  const resolved = resolveTarget(target);
  const automation = requireAutomation(resolved.automationId);
  if (teammateId && automation.teammate_id !== teammateId) {
    throw "That duty isn't yours; you can only catch up on your own follows.";
  }
  const { run, followIds } = await start(target, by, "tool");
  const title = titleOf(automation.id, followIds);
  const line = `Catching up on ${title}`;
  const change = recordChange({
    kind: automation.teammate_id ? "teammate" : "automation",
    action: "run",
    scope: null,
    repo_root: null,
    subject: automation.teammate_id
      ? requireTeammate(automation.teammate_id).name
      : automation.name,
    deltas: [{ key: "catch_up", after: title }],
    line,
    catch_up: {
      automation_id: automation.id,
      follow_ids: followIds,
      run_id: run.id,
    },
  });

  return { change, line, run };
}
