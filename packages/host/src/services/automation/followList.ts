/**
 * Reading a signal trigger's Following list. A leaf: the run prompt and the
 * watcher read it without the follow service's sources.
 */

import type { Automation, SignalFollow } from "./models";
import { renderSlackEmoji } from "../slack/emoji";

/** Threads followed before titles rendered emoji still hold raw shortcodes. */
export function cleanFollowTitles(follows: SignalFollow[]): SignalFollow[] {
  return follows.map((f) => {
    if (f.kind !== "slack_thread") {
      return f;
    }
    const title = renderSlackEmoji(f.title);

    return title === f.title ? f : { ...f, title: title || "Slack thread" };
  });
}

export function followsOf(automation: Automation): SignalFollow[] {
  return automation.follows ?? [];
}

export function activeFollows(automation: Automation): SignalFollow[] {
  return followsOf(automation).filter((f) => f.ended_at === null);
}

/** "#checkout-feedback until 29 Dec". */
export function followLine(follow: SignalFollow): string {
  if (follow.ends_at === null) {
    return follow.title;
  }
  const date = new Date(follow.ends_at).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });

  return `${follow.title} until ${date}`;
}

/** Follows that ended after `since` (the previous run's start), for the run to mention. */
export function endedSince(
  automation: Automation,
  since: number,
): SignalFollow[] {
  return followsOf(automation).filter(
    (f) => f.ended_at !== null && f.ended_at > since && f.parent_id === null,
  );
}
