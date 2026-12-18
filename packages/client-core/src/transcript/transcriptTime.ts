/**
 * When each transcript message was sent: which rows start a calendar day (a
 * day divider) and which start a run (a header line on the desktop). The TS
 * twin of ArgusCore's `TranscriptTime`; see spec/composites/transcript-time.md.
 */

import type { RemoteMessage } from "@argus/remote-protocol";
import { displayBlocks } from "./messageText";

/** Messages from one sender closer together than this read as one run. */
export const RUN_GAP_MS = 5 * 60_000;

/** What a transcript row is to the timeline. */
export type TimelineItem =
  /** Tool activity and work logs: no part in days or runs. */
  | { kind: "activity"; id: string }
  /** A divider row (handoff, duty run, wake, note): can start a day, never a run. */
  | { kind: "marker"; id: string; timestamp?: number }
  /** A message with something to read, from `sender` (see `messageSenderKey`). */
  | { kind: "message"; id: string; sender: string; timestamp?: number };

/** A calendar day in the user's time zone. */
export interface LocalDay {
  year: number;
  month: number;
  day: number;
}

/** What a message or marker shows besides itself. */
export interface TimelineMark {
  /** Set on the first row of a day: the divider above it. */
  day?: LocalDay;
  /** The first message of a run: the desktop draws its sender and time above it. */
  header: boolean;
}

/** Where the walk ended: what a row appended after the transcript (a streaming reply) continues. */
export interface TimelineEnd {
  day: LocalDay | null;
  sender: string | null;
  last: number;
}

export interface Timeline {
  marks: Map<string, TimelineMark>;
  end: TimelineEnd;
}

/** Intl's options; both default to the system's. */
export interface TimeFormat {
  locale?: string;
  timeZone?: string;
}

const dayFormatters = new Map<string, Intl.DateTimeFormat>();

function dayFormatter(timeZone: string | undefined): Intl.DateTimeFormat {
  const key = timeZone ?? "";
  let f = dayFormatters.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      year: "numeric",
      month: "numeric",
      day: "numeric",
      timeZone,
    });
    dayFormatters.set(key, f);
  }

  return f;
}

/** The calendar day `ms` falls on in `timeZone`. */
export function localDayOf(ms: number, timeZone?: string): LocalDay {
  const parts = dayFormatter(timeZone).formatToParts(new Date(ms));
  const part = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);

  return { year: part("year"), month: part("month"), day: part("day") };
}

export function sameDay(a: LocalDay | null | undefined, b: LocalDay): boolean {
  return (
    a != null && a.year === b.year && a.month === b.month && a.day === b.day
  );
}

/** "2026-12-05": a stable key for a day. */
export function dayKey(day: LocalDay): string {
  const pad = (n: number) => String(n).padStart(2, "0");

  return `${day.year}-${pad(day.month)}-${pad(day.day)}`;
}

function dayNumber(day: LocalDay): number {
  return Date.UTC(day.year, day.month - 1, day.day) / 86_400_000;
}

/** A fresh walk, before any row. */
export function timelineStart(): TimelineEnd {
  return { day: null, sender: null, last: 0 };
}

/** One row's mark, advancing `state` in place. Activity gets none. */
export function stepTimeline(
  state: TimelineEnd,
  item: TimelineItem,
  timeZone?: string,
): TimelineMark | null {
  if (item.kind === "activity") {
    return null;
  }
  const mark: TimelineMark = { header: false };
  // Undated rows join what's before them and never start a day.
  if (item.timestamp == null) {
    return mark;
  }
  const day = localDayOf(item.timestamp, timeZone);
  if (!sameDay(state.day, day)) {
    mark.day = day;
    state.day = day;
    state.sender = null;
  }
  if (item.kind === "message") {
    mark.header =
      state.sender !== item.sender || item.timestamp - state.last >= RUN_GAP_MS;
    state.sender = item.sender;
    state.last = item.timestamp;
  }

  return mark;
}

/** Marks for every message and marker, by id, and where the walk ended. */
export function transcriptTimeline(
  items: readonly TimelineItem[],
  timeZone?: string,
): Timeline {
  const marks = new Map<string, TimelineMark>();
  const end = timelineStart();
  for (const item of items) {
    const mark = stepTimeline(end, item, timeZone);
    if (mark) {
      marks.set(item.id, mark);
    }
  }

  return { marks, end };
}

/** The user, each named author, and the agent are separate senders. */
export function messageSenderKey(message: RemoteMessage): string {
  return message.role === "user" ? `user:${message.author ?? ""}` : "agent";
}

/** Who a header names: you, the person a message came from, or the agent. */
export function messageSenderName(
  message: RemoteMessage,
  agent: string,
): string {
  return message.role === "user" ? (message.author ?? "You") : agent;
}

/** Someone besides the engineer and the agent wrote here: only then do header lines name senders. */
export function hasThirdParty(messages: readonly RemoteMessage[]): boolean {
  return messages.some(
    (m) =>
      (m.role === "user" && !!m.author && !ARGUS_AUTHORS.has(m.author)) ||
      isAgentSent(m),
  );
}

/** Argus sending a prompt for the engineer (a blueprint, an automation); its badge says so, and it isn't someone else. */
const ARGUS_AUTHORS = new Set(["Argus", "Automation", "Blueprint", "Triage"]);

/** Another agent's send_agent_message; it names its sender on its own badge. */
function isAgentSent(m: RemoteMessage): boolean {
  return (
    m.source?.tool === "send_agent_message" &&
    !!(m.source.parent_agent_id || m.source.parent_label)
  );
}

/** A message's part in the timeline. */
export function timelineItemOf(message: RemoteMessage): TimelineItem {
  if (
    message.handoff ||
    message.duty_run ||
    message.wake ||
    message.change ||
    message.note ||
    message.role === "system"
  ) {
    return { kind: "marker", id: message.id, timestamp: message.timestamp };
  }
  if (
    displayBlocks(message).length === 0 &&
    !message.images?.length &&
    !message.command
  ) {
    return { kind: "activity", id: message.id };
  }

  return {
    kind: "message",
    id: message.id,
    sender: messageSenderKey(message),
    timestamp: message.timestamp,
  };
}

/** "Today", "Yesterday", "Saturday, December 5", or with the year for an earlier year. */
export function dayLabel(
  day: LocalDay,
  now: number = Date.now(),
  { locale, timeZone }: TimeFormat = {},
): string {
  const today = localDayOf(now, timeZone);
  const diff = dayNumber(today) - dayNumber(day);
  if (diff === 0) {
    return "Today";
  }
  if (diff === 1) {
    return "Yesterday";
  }

  // The day itself, formatted at UTC noon so no zone can move it.
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: day.year === today.year ? undefined : "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(day.year, day.month - 1, day.day, 12)));
}

/** A message's time: "10:44 PM", or "22:44" on a 24-hour clock. */
export function messageTimeLabel(
  ms: number,
  { locale, timeZone }: TimeFormat = {},
): string {
  return new Intl.DateTimeFormat(locale, {
    timeStyle: "short",
    timeZone,
  }).format(ms);
}

/** A time's tooltip: "Saturday, December 5, 2026 at 6:15 AM". */
export function messageTimeTooltip(
  ms: number,
  { locale, timeZone }: TimeFormat = {},
): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "full",
    timeStyle: "short",
    timeZone,
  }).format(ms);
}

/** When "Today" next turns into "Yesterday", in the system's time zone. */
export function nextLocalMidnight(now: number = Date.now()): number {
  const d = new Date(now);

  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
}
