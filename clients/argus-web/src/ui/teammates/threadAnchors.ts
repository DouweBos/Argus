/**
 * Side threads drawn into a teammate's one conversation, Slack style: each as
 * the message that started it, in time order, with its replies a click away.
 */

import type { TeammateThread } from "@argus/remote-protocol";
import { formatRelative } from "@argus/client-core";
import type { RemoteMessage } from "../../lib/protocol";
import { threadLastActiveAt } from "./teammateRowText";

const ANCHOR_PREFIX = "thread-anchor:";

/** Slack, Linear and handoff threads that have a first message; earlier direct chats aren't anchored. */
export function anchoredThreads(threads: readonly TeammateThread[]): TeammateThread[] {
  return threads
    .filter((t) => !t.archived && !t.main && t.surface !== "direct" && t.anchor)
    .sort((a, b) => (a.anchor?.at ?? 0) - (b.anchor?.at ?? 0));
}

/** A client-only user message standing in for the thread's first message. */
export function anchorMessage(thread: TeammateThread): RemoteMessage {
  const anchor = thread.anchor;

  return {
    id: `${ANCHOR_PREFIX}${thread.id}`,
    role: "user",
    text_blocks: [anchor?.text ?? thread.title],
    tool_calls: [],
    timestamp: anchor?.at ?? thread.created_at,
    ...(anchor?.author ? { author: anchor.author } : {}),
    ...(anchor?.author_url ? { author_url: anchor.author_url } : {}),
  };
}

/** The thread a synthetic anchor message stands for; null for a real message. */
export function anchorThreadId(msg: RemoteMessage): string | null {
  return msg.id.startsWith(ANCHOR_PREFIX) ? msg.id.slice(ANCHOR_PREFIX.length) : null;
}

/** "3 replies · last reply 2m ago"; with none yet, "Reply" where this client can, else "View thread". */
export function threadReplyLabel(
  thread: TeammateThread,
  canReply: boolean,
  now = Date.now(),
): string {
  const count = thread.reply_count ?? 0;
  if (count === 0) {
    return canReply ? "Reply" : "View thread";
  }
  const replies = count === 1 ? "1 reply" : `${count} replies`;

  return `${replies} · last reply ${formatRelative(threadLastActiveAt(thread), now)}`;
}
