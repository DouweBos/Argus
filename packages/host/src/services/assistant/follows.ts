/**
 * Following on a signal automation, changed on the user's behalf by the
 * assistant: the same service the Following editor calls, recorded for Undo.
 */

import type { AssistantChange } from "@argus/remote-protocol";
import { followLine, followsOf } from "../automation/followList";
import {
  addFollow,
  extendFollow,
  removeFollow,
  restoreFollows,
} from "../automation/follows";
import { requireAutomation, updateAutomation } from "../automation/manager";
import { recordChange } from "./undo";

const base = { kind: "automation", scope: null, repo_root: null } as const;

export async function assistantFollow(
  automationId: string,
  input: {
    url: string;
    reason: string;
    endsAt: number | null;
    terms?: string[];
  },
): Promise<{ change: AssistantChange; line: string }> {
  const added = await addFollow(automationId, input.url, {
    reason: input.reason,
    endsAt: input.endsAt,
    terms: input.terms ?? null,
    by: "user",
  });
  const extra =
    added.derived.length > 0 ? ` and ${added.derived.length} linked` : "";
  const line = `Now following ${followLine(added.follow)}${extra}`;
  const change = recordChange(
    {
      ...base,
      action: "follow",
      subject: requireAutomation(automationId).name,
      deltas: [{ key: "following", after: followLine(added.follow) }],
      line,
      catch_up: {
        automation_id: automationId,
        follow_ids: [added.follow.id, ...added.derived.map((d) => d.id)],
        run_id: null,
      },
    },
    () => {
      restoreFollows(automationId, added.before);
      updateAutomation(automationId, { trigger: added.beforeOn });
    },
  );

  return { change, line };
}

export function assistantUnfollow(
  automationId: string,
  followId: string,
): { change: AssistantChange; line: string } {
  const removed = removeFollow(automationId, followId, "user");
  const line = `Stopped following ${removed.follow.title}`;
  const change = recordChange(
    {
      ...base,
      action: "unfollow",
      subject: requireAutomation(automationId).name,
      deltas: [{ key: "following", before: removed.follow.title }],
      line,
    },
    () => {
      restoreFollows(automationId, removed.before);
    },
  );

  return { change, line };
}

/** A new end for a follow and what came with it, or none; an ended one comes back. */
export function assistantExtendFollow(
  automationId: string,
  followId: string,
  endsAt: number | null,
): { change: AssistantChange; line: string } {
  const extended = extendFollow(automationId, followId, endsAt, "user");
  const line = `Now following ${followLine(extended.follow)}`;
  const change = recordChange(
    {
      ...base,
      action: "follow",
      subject: requireAutomation(automationId).name,
      deltas: [{ key: "following", after: followLine(extended.follow) }],
      line,
    },
    () => {
      restoreFollows(automationId, extended.before);
    },
  );

  return { change, line };
}

/** Each follow as the assistant reads it, with the id unfollow takes. */
export function followSummaries(automationId: string) {
  return followsOf(requireAutomation(automationId)).map((f) => ({
    follow_id: f.id,
    kind: f.kind,
    title: f.title,
    url: f.url,
    reason: f.reason,
    feature_terms: f.feature_terms,
    via: f.via,
    ends_at: f.ends_at ? new Date(f.ends_at).toISOString() : null,
    ended: f.ended_at !== null,
    unreachable: f.unreachable,
  }));
}
