/**
 * Catch up: one run of a signal duty handed what already happened on items it
 * just started following. A followed run, so it stays inside Argus. The
 * follows' cursors move past what it covered, so later polls never fire it
 * again.
 */

import type { AutomationRun, SignalFollow } from "./models";
import { pollFollow } from "../signals/follows/events";
import { pullRequestFacts } from "../signals/follows/pullRequest";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import { followsOf } from "./followList";
import { requireAutomation } from "./manager";
import { startAutomationRun } from "./runner";
import { toAutomationEvent } from "./signalWatch";
import { advanceFollowCursor } from "./signalWatchState";

const DAY_MS = 24 * 60 * 60_000;
/** How far back a channel, a project or a feature search looks without a merged PR. */
export const CATCH_UP_DAYS = 30;

export type CatchUpBy = "assistant" | "teammate" | "user";
export type CatchUpSurface = "follow_line" | "following_menu" | "tool";

/** The follows named and everything derived from them, still active. */
function catchUpSet(all: SignalFollow[], ids: string[]): SignalFollow[] {
  const wanted = new Set(ids);
  for (const f of all) {
    if (f.parent_id && wanted.has(f.parent_id)) {
      wanted.add(f.id);
    }
  }

  return all.filter((f) => wanted.has(f.id) && f.ended_at === null);
}

/** Since a followed PR merged, the newest if several; otherwise 30 days. */
async function windowStart(follows: SignalFollow[], now: number) {
  const merged = await Promise.all(
    follows
      .filter((f) => f.kind === "pull_request")
      .map(async (f) =>
        f.ref.repo && f.ref.number
          ? ((await pullRequestFacts(f.ref.repo, f.ref.number))?.mergedAt ??
            null)
          : null,
      ),
  );
  const newest = Math.max(0, ...merged.filter((m): m is number => m !== null));

  return newest > 0 ? newest : now - CATCH_UP_DAYS * DAY_MS;
}

/** Where each kind starts looking: a thread, PR or issue from its start. */
function cursorFor(follow: SignalFollow, since: number): number {
  return follow.kind === "slack_channel" || follow.kind === "linear_project"
    ? since
    : 0;
}

function countBucket(n: number): "0" | "1-10" | "11-50" | "51+" {
  if (n === 0) {
    return "0";
  }
  if (n <= 10) {
    return "1-10";
  }

  return n <= 50 ? "11-50" : "51+";
}

/** Start the catch-up run for `followIds` and what came with them. */
export async function catchUpFollows(
  automationId: string,
  followIds: string[],
  opts: { by: CatchUpBy; surface: CatchUpSurface; now?: number },
): Promise<AutomationRun> {
  const now = opts.now ?? Date.now();
  const automation = requireAutomation(automationId);
  if (automation.trigger.kind !== "signal") {
    throw "Only a signal trigger follows things to catch up on.";
  }
  const follows = catchUpSet(followsOf(automation), followIds);
  if (follows.length === 0) {
    throw "Those items aren't followed any more.";
  }
  const since = await windowStart(follows, now);
  const polls = await Promise.all(
    follows.map(async (f) => ({
      follow: f,
      poll: await pollFollow(f, cursorFor(f, since), { openOnly: true }),
    })),
  );
  const events = polls.flatMap(({ poll }) =>
    poll.events.map((e) => toAutomationEvent(e, now)),
  );
  // Everything up to now is the catch-up's; later polls start after it.
  for (const { follow, poll } of polls) {
    advanceFollowCursor(automationId, follow.id, Math.max(now, poll.cursor));
  }
  const titles = follows.filter((f) => f.parent_id === null);
  const run = startAutomationRun(
    automationId,
    `Catch up on ${titles.length === 1 ? titles[0]!.title : `${titles.length} followed items`}`,
    { events, catchUpSince: since },
  );
  telemetryCapture("signal_follow_caught_up", {
    by: opts.by,
    surface: opts.surface,
    item_count: follows.length,
    event_count: countBucket(events.length),
    outcome: run.status === "skipped" ? "skipped" : "started",
  });

  return run;
}
