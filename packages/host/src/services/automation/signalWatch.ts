/**
 * The signal trigger's poller. Driven by the scheduler's tick, it asks the
 * connected sources what is true now for each enabled signal automation every
 * few minutes and queues new events with the dispatcher (`eventDispatch.ts`). Decisions
 * live in `signalTrigger.ts`; this file owns fetching, the persisted state and
 * the in-flight guard.
 */

import type { Automation, AutomationEvent } from "./models";
import type { SignalTrigger } from "./signalTrigger";
import type { SignalEvent } from "../signals/types";
import { warn } from "@argus/host/logger";
import { FOLLOW_EVENT_FOR, pollFollow } from "../signals/follows/events";
import { collectSignalEvents, enrichSignalEvent } from "../signals/registry";
import { FOLLOW_EVENT_ORIGIN } from "../signals/types";
import {
  drainAutomationEvents,
  enqueueAutomationEvents,
} from "./eventDispatch";
import { activeFollows } from "./followList";
import { expireFollows, noteFollowReach } from "./follows";
import { listAutomations } from "./manager";
import {
  decideSignalEvents,
  matchingEvents,
  signalStateKey,
} from "./signalTrigger";
import {
  loadState,
  resetSignalWatchState,
  saveState,
} from "./signalWatchState";

/** How often a signal trigger looks; `gh search` allows 30 calls a minute. */
export const SIGNAL_POLL_MS = 2 * 60_000;
/** A failing job's log is a download; past this many new events, skip it. */
const MAX_ENRICHED = 5;

const lastPoll = new Map<string, number>();
const inFlight = new Set<string>();
/** Test hook: forget everything held in memory. */
export function resetSignalWatch(): void {
  resetSignalWatchState();
  lastPoll.clear();
  inFlight.clear();
}

/**
 * Poll every signal automation that is due. Resolves once this call's polls
 * have settled, so tests can await it; the scheduler doesn't.
 */
export async function pollSignalTriggers(now: number): Promise<void> {
  expireFollows(now);
  const state = loadState();
  const live = new Set<string>();
  const polls: Promise<void>[] = [];

  for (const automation of listAutomations()) {
    if (!automation.enabled || automation.trigger.kind !== "signal") {
      continue;
    }
    live.add(automation.id);
    const last = lastPoll.get(automation.id) ?? 0;
    if (inFlight.has(automation.id) || now - last < SIGNAL_POLL_MS) {
      continue;
    }
    lastPoll.set(automation.id, now);
    inFlight.add(automation.id);
    polls.push(
      pollOne(automation, automation.trigger, now)
        .catch((e: unknown) => {
          warn(`signal watch ${automation.id}: ${String(e)}`);
        })
        .finally(() => inFlight.delete(automation.id)),
    );
  }

  // Paused or deleted: drop the baseline, so turning it back on never fires
  // on whatever piled up in between.
  const stale = Object.keys(state).filter((id) => !live.has(id));
  if (stale.length > 0) {
    for (const id of stale) {
      lastPoll.delete(id);
    }
    saveState(
      Object.fromEntries(Object.entries(state).filter(([id]) => live.has(id))),
    );
  }

  await Promise.all(polls);
}

async function pollOne(
  automation: Automation,
  trigger: SignalTrigger,
  now: number,
): Promise<void> {
  const repoRoots = automation.scope.repo_roots;
  const [{ events }, followed] = await Promise.all([
    collectSignalEvents({ kinds: trigger.on, repoRoots }),
    pollFollows(automation, trigger, now),
  ]);
  const previous = loadState()[automation.id] ?? null;
  const decision = decideSignalEvents({
    key: signalStateKey(trigger, repoRoots),
    previous,
    matching: matchingEvents(events, trigger, repoRoots),
    now,
  });
  saveState({
    ...loadState(),
    [automation.id]: {
      ...decision.state,
      cursors: laterCursors(
        loadState()[automation.id]?.cursors ?? {},
        followed.cursors,
      ),
    },
  });

  if (decision.fresh.length === 0 && followed.events.length === 0) {
    return;
  }
  const fired = await Promise.all(
    decision.fresh.map(async (raw, i) =>
      toAutomationEvent(
        i < MAX_ENRICHED ? await enrichSignalEvent(raw) : raw,
        now,
      ),
    ),
  );
  enqueueAutomationEvents(automation.id, [
    ...fired,
    ...followed.events.map((e) => toAutomationEvent(e, now)),
  ]);
  drainAutomationEvents(now);
}

/**
 * New events on everything the trigger follows, whatever its projects and
 * labels. A follow without a cursor starts from now, so nothing that already
 * happened there fires.
 */
async function pollFollows(
  automation: Automation,
  trigger: SignalTrigger,
  now: number,
): Promise<{ events: SignalEvent[]; cursors: Record<string, number> }> {
  const known = loadState()[automation.id]?.cursors ?? {};
  const watched = activeFollows(automation).filter((f) =>
    trigger.on.includes(FOLLOW_EVENT_FOR[f.kind]),
  );
  const cursors: Record<string, number> = {};
  const reach = new Map<string, string | null>();
  const events: SignalEvent[] = [];
  await Promise.all(
    watched.map(async (follow) => {
      const cursor = known[follow.id];
      if (cursor === undefined) {
        cursors[follow.id] = now;

        return;
      }
      const poll = await pollFollow(follow, cursor);
      cursors[follow.id] = poll.cursor;
      reach.set(follow.id, poll.unreachable);
      events.push(...poll.events);
    }),
  );
  if (reach.size > 0) {
    noteFollowReach(automation.id, reach);
  }

  return { events, cursors };
}

/** A catch-up may have moved a cursor on while this poll ran; never move one back. */
function laterCursors(
  saved: Record<string, number>,
  polled: Record<string, number>,
): Record<string, number> {
  const next = { ...saved };
  for (const [id, at] of Object.entries(polled)) {
    next[id] = Math.max(at, saved[id] ?? 0);
  }

  return next;
}

export function toAutomationEvent(
  event: SignalEvent,
  now: number,
): AutomationEvent {
  return {
    origin: event.detail.follow_id ? FOLLOW_EVENT_ORIGIN : "signal",
    kind: event.kind,
    summary: `${event.kind} ${event.item.external_id}`,
    items: [event.item],
    payload: { kind: event.kind, ...event.detail },
    received_at: now,
  };
}
