/**
 * What a side thread shows in its teammate's one conversation: the message
 * that started it, how many replies followed, and whether any are unread.
 * Unread is the thread session's own triage flag, the one sessions use.
 */

import type { SlackBlock } from "../slack/api";
import { addHostEventSink, emitHostEvent } from "@argus/host/bus";
import { markSessionUnread, sessionTriage } from "../session/triage";
import { teammateThreadForSession } from "./threadSessions";

const ANCHOR_MAX_CHARS = 4000;

export interface TeammateThreadAnchor {
  text: string;
  /** Who said it; null for the engineer at this host. */
  author: string | null;
  /** The Slack message or Linear comment it came from. */
  author_url: string | null;
  at: number;
}

export interface StoredSlackPost {
  team_id: string;
  channel: string;
  ts: string;
  /** The reply as posted, without the teammate's name in front. */
  text: string;
  at: number;
  edited_at: number | null;
  /** The message's links and buttons, re-sent with an edit so it keeps them. */
  blocks?: SlackBlock[];
}

/** A posted reply on the wire: where it went stays on the host. */
export interface TeammateSlackPost {
  ts: string;
  text: string;
  at: number;
  edited_at: number | null;
}

export function wirePosts(
  posts: StoredSlackPost[] | undefined,
): TeammateSlackPost[] {
  return (posts ?? []).map(({ ts, text, at, edited_at }) => ({
    ts,
    text,
    at,
    edited_at,
  }));
}

/** The activity fields a stored thread keeps. */
export interface ThreadActivity {
  surface: "direct" | "handoff" | "linear" | "slack";
  anchor?: TeammateThreadAnchor | null;
  reply_count?: number;
}

/** The first message anchors the thread; every later one is a reply. */
export function recordThreadMessage(
  thread: ThreadActivity,
  text: string,
  from: { author?: string; authorUrl?: string },
  at: number,
): void {
  if (!thread.anchor) {
    thread.anchor = {
      text: text.trim().slice(0, ANCHOR_MAX_CHARS),
      author: from.author ?? null,
      author_url: from.authorUrl ?? null,
      at,
    };

    return;
  }
  thread.reply_count = (thread.reply_count ?? 0) + 1;
}

/** The teammate answered in it. */
export function recordThreadReply(thread: ThreadActivity): void {
  if (thread.anchor) {
    thread.reply_count = (thread.reply_count ?? 0) + 1;
  }
}

/** Someone wrote in from Slack or Linear while nobody had it open. */
export async function markIncomingUnread(
  thread: ThreadActivity,
  sessionId: string,
): Promise<void> {
  if (thread.surface !== "slack" && thread.surface !== "linear") {
    return;
  }
  const { isSessionViewed } = await import("../agent/warmPolicy");
  if (!isSessionViewed(sessionId)) {
    markSessionUnread(sessionId);
  }
}

export function threadUnread(sessionId: string): boolean {
  return sessionTriage(sessionId).unread;
}

const lastUnread = new Map<string, boolean>();
let unsubscribe: (() => void) | null = null;

/** A thread session read or unread changes its teammate's thread list. */
export function startThreadUnread(): void {
  unsubscribe ??= addHostEventSink((channel, args) => {
    if (channel !== "session:updated") {
      return;
    }
    const id = (args[0] as { id?: unknown } | null)?.id;
    if (typeof id !== "string" || !teammateThreadForSession(id)) {
      return;
    }
    const unread = threadUnread(id);
    if (lastUnread.get(id) !== unread) {
      lastUnread.set(id, unread);
      emitHostEvent("teammate_threads:changed", {});
    }
  });
}

export function stopThreadUnread(): void {
  unsubscribe?.();
  unsubscribe = null;
  lastUnread.clear();
}
