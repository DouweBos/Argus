/**
 * What a signal trigger's Following section shows: the active and ended
 * groups, derived items under the one they came from, and each row's words.
 */

import type { RemoteAutomationDetail } from "@argus/remote-protocol";

/** One item a signal trigger follows, as `automations.get` reports it. Host-owned: never sent back. */
export type SignalFollow = NonNullable<
  RemoteAutomationDetail["follows"]
>[number];
export type SignalFollowKind = SignalFollow["kind"];

const DAY_MS = 24 * 60 * 60_000;

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export type FollowSource = "github" | "linear" | "slack";

export const FOLLOW_SOURCES: Record<SignalFollowKind, FollowSource> = {
  slack_thread: "slack",
  slack_channel: "slack",
  pull_request: "github",
  linear_issue: "linear",
  linear_project: "linear",
};

export interface FollowRow {
  follow: SignalFollow;
  /** 1 for an item derived from the row above it (a PR's linked issue or its project). */
  depth: 0 | 1;
  /** Ends before tomorrow is over: the subtitle says so and Extend leads the menu. */
  endingSoon: boolean;
  /** Reason · feature terms · when it ends, or "via #12 · …" for a derived item. */
  subtitle: string;
}

export interface FollowGroups {
  active: FollowRow[];
  ended: FollowRow[];
}

function startOfDay(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);

  return d.getTime();
}

/** "29 Dec", with the year when it isn't this one. */
export function followDate(ms: number, now: number = Date.now()): string {
  const d = new Date(ms);
  const base = `${d.getDate()} ${MONTHS[d.getMonth()]}`;

  return d.getFullYear() === new Date(now).getFullYear()
    ? base
    : `${base} ${d.getFullYear()}`;
}

/** Whole local days from today to `ms`: 0 today, 1 tomorrow. */
function daysAway(ms: number, now: number): number {
  return Math.round((startOfDay(ms) - startOfDay(now)) / DAY_MS);
}

export function isFollowEnded(follow: SignalFollow, now = Date.now()): boolean {
  return (
    follow.ended_at !== null ||
    (follow.ends_at !== null && follow.ends_at <= now)
  );
}

export function isFollowEndingSoon(
  follow: SignalFollow,
  now = Date.now(),
): boolean {
  return (
    !isFollowEnded(follow, now) &&
    follow.ends_at !== null &&
    daysAway(follow.ends_at, now) <= 1
  );
}

/** "until 29 Dec", "ends tomorrow", "ends today", "no end", or "ended 3 Dec". */
export function followEndLabel(follow: SignalFollow, now = Date.now()): string {
  if (isFollowEnded(follow, now)) {
    const at = follow.ended_at ?? follow.ends_at ?? now;

    return `ended ${followDate(at, now)}`;
  }
  if (follow.ends_at === null) {
    return "no end";
  }
  const days = daysAway(follow.ends_at, now);
  if (days <= 0) {
    return "ends today";
  }
  if (days === 1) {
    return "ends tomorrow";
  }

  return `until ${followDate(follow.ends_at, now)}`;
}

export function followSubtitle(follow: SignalFollow, now = Date.now()): string {
  return [
    follow.via,
    follow.reason.trim(),
    follow.feature_terms.join(", "),
    followEndLabel(follow, now),
  ]
    .filter(Boolean)
    .join(" · ");
}

function row(follow: SignalFollow, depth: 0 | 1, now: number): FollowRow {
  return {
    follow,
    depth,
    endingSoon: isFollowEndingSoon(follow, now),
    subtitle: followSubtitle(follow, now),
  };
}

/** Newest first, each derived item right under the one it came from, oldest first. */
function tree(follows: SignalFollow[], now: number): FollowRow[] {
  const ids = new Set(follows.map((f) => f.id));
  const isChild = (f: SignalFollow) =>
    f.parent_id !== null && ids.has(f.parent_id);
  const parents = follows
    .filter((f) => !isChild(f))
    .sort((a, b) => b.added_at - a.added_at);
  const rows: FollowRow[] = [];
  for (const parent of parents) {
    rows.push(row(parent, 0, now));
    for (const child of follows
      .filter((f) => f.parent_id === parent.id)
      .sort((a, b) => a.added_at - b.added_at)) {
      rows.push(row(child, 1, now));
    }
  }

  return rows;
}

/** The Following section's two groups; Ended is kept 30 days by the computer, then dropped. */
export function followGroups(
  follows: readonly SignalFollow[],
  now = Date.now(),
): FollowGroups {
  const active = follows.filter((f) => !isFollowEnded(f, now));
  const ended = follows.filter((f) => isFollowEnded(f, now));

  return { active: tree(active, now), ended: tree(ended, now) };
}

export type FollowExtension = "1m" | "1w" | "2w" | "none";

export const FOLLOW_EXTENSIONS: { id: FollowExtension; label: string }[] = [
  { id: "1w", label: "1 week" },
  { id: "2w", label: "2 weeks" },
  { id: "1m", label: "1 month" },
  { id: "none", label: "No end" },
];

/** The new end for Extend: counted from the current end, or from now once that has passed. Null is no end. */
export function extendedEnd(
  follow: Pick<SignalFollow, "ended_at" | "ends_at">,
  by: FollowExtension,
  now = Date.now(),
): number | null {
  if (by === "none") {
    return null;
  }
  const from =
    follow.ended_at === null && follow.ends_at !== null && follow.ends_at > now
      ? follow.ends_at
      : now;
  if (by === "1m") {
    const d = new Date(from);
    d.setMonth(d.getMonth() + 1);

    return d.getTime();
  }

  return from + (by === "1w" ? 7 : 14) * DAY_MS;
}

/** What an empty Following section says; a teammate's duty names whom to send links to. */
export function followingEmptyMessage(handle?: string | null): string {
  return handle
    ? `Send @${handle} a Slack thread, a channel or a pull request to follow.`
    : "Add a Slack thread, a channel, a pull request, or a Linear issue or project to follow.";
}
