/**
 * A signal trigger's Following list: add a pasted link, extend or stop a
 * follow, and end the ones past their date. A pull request brings its linked
 * Linear issues and their projects along; those end and go with it.
 */

import type { Automation, SignalFollow } from "./models";
import type { ResolvedFollow } from "../signals/follows/resolve";
import crypto from "node:crypto";
import { FOLLOW_EVENT_FOR } from "../signals/follows/events";
import { parseFollowLink } from "../signals/follows/links";
import { resolveFollowLink } from "../signals/follows/resolve";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import { followsOf } from "./followList";
import {
  listAutomations,
  requireAutomation,
  setAutomationFollows,
  updateAutomation,
} from "./manager";
import { setFollowCursor } from "./signalWatchState";

export const DEFAULT_FOLLOW_DAYS = 14;
const DAY_MS = 24 * 60 * 60_000;
/** An ended follow stays listed this long, then goes. */
export const ENDED_KEEP_MS = 30 * DAY_MS;
export const ADDED_BY_YOU = "Added by you";

export type FollowActor = "teammate" | "user";

export { activeFollows, endedSince, followLine, followsOf } from "./followList";

function requireSignal(id: string): Automation {
  const automation = requireAutomation(id);
  if (automation.trigger.kind !== "signal") {
    throw "Only a signal trigger can follow things. Switch its trigger to When something happens first.";
  }

  return automation;
}

function sameItem(
  a: Pick<SignalFollow, "kind" | "ref">,
  b: Pick<SignalFollow, "kind" | "ref">,
): boolean {
  if (a.kind !== b.kind) {
    return false;
  }
  const r = a.ref;
  const s = b.ref;

  return (
    r.channel === s.channel &&
    r.thread_ts === s.thread_ts &&
    r.repo === s.repo &&
    r.number === s.number &&
    r.identifier === s.identifier &&
    r.project_id === s.project_id
  );
}

export interface AddedFollow {
  automation: Automation;
  follow: SignalFollow;
  derived: SignalFollow[];
  /** The list as it was, for Undo. */
  before: SignalFollow[];
  /** The trigger's events as they were, for Undo. */
  beforeOn: Automation["trigger"];
}

/**
 * Follow `url`. Following something already followed updates its reason and
 * end instead. The trigger's matching events are turned on, since a follow
 * with its event off would never fire.
 */
export async function addFollow(
  automationId: string,
  url: string,
  opts: {
    reason?: string;
    endsAt?: number | null;
    /** A PR's feature terms, when the caller derived them. */
    terms?: string[] | null;
    by: FollowActor;
    now?: number;
  },
): Promise<AddedFollow> {
  const now = opts.now ?? Date.now();
  requireSignal(automationId);
  const link = parseFollowLink(url);
  const tree = await resolveFollowLink(link, opts.terms ?? null);
  // Re-read: resolving took a while and the list may have changed meanwhile.
  const automation = requireSignal(automationId);
  const before = followsOf(automation);
  const beforeOn = automation.trigger;
  const reason = opts.reason?.trim() || ADDED_BY_YOU;
  const endsAt =
    opts.endsAt === undefined
      ? now + DEFAULT_FOLLOW_DAYS * DAY_MS
      : opts.endsAt;

  const make = (
    r: ResolvedFollow,
    parent: SignalFollow | null,
  ): SignalFollow => {
    const existing = before.find((f) => sameItem(f, r));

    return {
      ...r,
      id: existing?.id ?? crypto.randomUUID(),
      reason,
      parent_id: parent?.id ?? null,
      via:
        parent && parent.kind === "pull_request"
          ? `#${parent.ref.number}`
          : null,
      added_at: existing?.added_at ?? now,
      ends_at: endsAt,
      ended_at: null,
      feature_terms:
        r.feature_terms.length > 0
          ? r.feature_terms
          : (existing?.feature_terms ?? []),
    };
  };
  const follow = make(tree.follow, null);
  const derived = tree.derived.map((d) => make(d, follow));
  const touched = [follow, ...derived];
  const next = [
    ...before.filter((f) => !touched.some((t) => t.id === f.id)),
    ...touched,
  ];

  for (const f of touched) {
    if (!before.some((b) => b.id === f.id && b.ended_at === null)) {
      setFollowCursor(automationId, f.id, now);
    }
  }
  const wanted = new Set(touched.map((f) => FOLLOW_EVENT_FOR[f.kind]));
  if (follow.kind === "pull_request" && follow.feature_terms.length > 0) {
    wanted.add("feature_mentioned");
  }
  const trigger = automation.trigger;
  if (
    trigger.kind === "signal" &&
    [...wanted].some((k) => !trigger.on.includes(k))
  ) {
    updateAutomation(automationId, {
      trigger: { ...trigger, on: [...new Set([...trigger.on, ...wanted])] },
    });
  }
  const saved = setAutomationFollows(automationId, next);
  telemetryCapture("signal_follow_changed", {
    action: "add",
    kind: follow.kind,
    by: opts.by,
    derived_count: derived.length,
    reachable: follow.unreachable === null,
  });

  return { automation: saved, follow, derived, before, beforeOn };
}

/** A follow and everything derived from it. */
function withChildren(list: SignalFollow[], id: string): Set<string> {
  const ids = new Set([id]);
  for (const f of list) {
    if (f.parent_id && ids.has(f.parent_id)) {
      ids.add(f.id);
    }
  }

  return ids;
}

function requireFollow(automation: Automation, followId: string): SignalFollow {
  const follow = followsOf(automation).find((f) => f.id === followId);
  if (!follow) {
    throw "That item isn't followed any more.";
  }

  return follow;
}

/** A new end, or none; an ended follow comes back. */
export function extendFollow(
  automationId: string,
  followId: string,
  endsAt: number | null,
  by: FollowActor,
  now: number = Date.now(),
): { automation: Automation; follow: SignalFollow; before: SignalFollow[] } {
  const automation = requireAutomation(automationId);
  const follow = requireFollow(automation, followId);
  const before = followsOf(automation);
  const ids = withChildren(before, followId);
  const next = before.map((f) => {
    if (!ids.has(f.id)) {
      return f;
    }
    if (f.ended_at !== null) {
      setFollowCursor(automationId, f.id, now);
    }

    return { ...f, ends_at: endsAt, ended_at: null };
  });
  telemetryCapture("signal_follow_changed", {
    action: "extend",
    kind: follow.kind,
    by,
    derived_count: ids.size - 1,
    reachable: follow.unreachable === null,
  });
  const saved = setAutomationFollows(automationId, next);

  return {
    automation: saved,
    follow: next.find((f) => f.id === followId)!,
    before,
  };
}

/** Stop following an item and what was derived from it. */
export function removeFollow(
  automationId: string,
  followId: string,
  by: FollowActor,
): { automation: Automation; follow: SignalFollow; before: SignalFollow[] } {
  const automation = requireAutomation(automationId);
  const follow = requireFollow(automation, followId);
  const before = followsOf(automation);
  const ids = withChildren(before, followId);
  telemetryCapture("signal_follow_changed", {
    action: "remove",
    kind: follow.kind,
    by,
    derived_count: ids.size - 1,
    reachable: follow.unreachable === null,
  });

  return {
    automation: setAutomationFollows(
      automationId,
      before.filter((f) => !ids.has(f.id)),
    ),
    follow,
    before,
  };
}

/** Put a list back exactly, for Undo. */
export function restoreFollows(
  automationId: string,
  follows: SignalFollow[],
  now: number = Date.now(),
): Automation {
  const current = followsOf(requireAutomation(automationId));
  for (const f of follows) {
    if (
      f.ended_at === null &&
      !current.some((c) => c.id === f.id && c.ended_at === null)
    ) {
      setFollowCursor(automationId, f.id, now);
    }
  }

  return setAutomationFollows(automationId, follows);
}

/** End what is past its date (children with their parent) and drop what ended over 30 days ago. */
export function expireFollows(now: number = Date.now()): void {
  for (const automation of listAutomations()) {
    const list = followsOf(automation);
    if (list.length === 0) {
      continue;
    }
    const ending = new Set<string>();
    for (const f of list) {
      if (f.ended_at === null && f.ends_at !== null && f.ends_at <= now) {
        for (const id of withChildren(list, f.id)) {
          ending.add(id);
        }
      }
    }
    const next = list
      .map((f) =>
        ending.has(f.id) && f.ended_at === null ? { ...f, ended_at: now } : f,
      )
      .filter((f) => f.ended_at === null || now - f.ended_at < ENDED_KEEP_MS);
    if (ending.size === 0 && next.length === list.length) {
      continue;
    }
    for (const f of list) {
      if (ending.has(f.id) && f.parent_id === null) {
        telemetryCapture("signal_follow_changed", {
          action: "ended",
          kind: f.kind,
          by: "user",
          derived_count: 0,
          reachable: f.unreachable === null,
        });
      }
    }
    setAutomationFollows(automation.id, next);
  }
}

/** Record what a poll learnt about reachability; persists only on a change. */
export function noteFollowReach(
  automationId: string,
  reach: Map<string, string | null>,
): void {
  const automation = requireAutomation(automationId);
  const list = followsOf(automation);
  if (!list.some((f) => reach.has(f.id) && reach.get(f.id) !== f.unreachable)) {
    return;
  }
  setAutomationFollows(
    automationId,
    list.map((f) =>
      reach.has(f.id) ? { ...f, unreachable: reach.get(f.id) ?? null } : f,
    ),
  );
}
