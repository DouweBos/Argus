/** A Slack thread's replies as the teammate posted them, drawn into that thread's chat. */

import type { TeammateSlackPost, TeammateThread } from "@argus/remote-protocol";
import type { RemoteMessage } from "../../lib/protocol";

const POST_PREFIX = "slack-post:";

/** The thread's posts, or none when it isn't a Slack thread or the computer is too old to say. */
export function slackPostsOf(thread: TeammateThread | null | undefined): TeammateSlackPost[] {
  return thread?.surface === "slack" ? (thread.slack_posts ?? []) : [];
}

/** A client-only reply from the teammate standing in for one post. */
export function slackPostMessage(post: TeammateSlackPost): RemoteMessage {
  return {
    id: `${POST_PREFIX}${post.ts}`,
    role: "assistant",
    text_blocks: [post.text],
    tool_calls: [],
    timestamp: post.at,
  };
}

/** The Slack `ts` a synthetic post message stands for; null for a real message. */
export function slackPostTs(msg: RemoteMessage): string | null {
  return msg.id.startsWith(POST_PREFIX) ? msg.id.slice(POST_PREFIX.length) : null;
}
