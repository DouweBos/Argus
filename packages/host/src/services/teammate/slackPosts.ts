/**
 * What a teammate posted into its Slack thread, kept on the thread so Argus
 * shows it as sent and can edit or delete it there with the same `ts`.
 */

import type { StoredSlackPost } from "./threadActivity";
import type { SlackApiError, SlackBlock } from "../slack/api";
import { withBody } from "../slack/blocks";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import { requireTeammate } from "./manager";
import { saveThreads, threadRecord, type StoredThread } from "./threads";

/** Older posts drop off; the Slack messages themselves stay. */
const MAX_POSTS = 100;

export function recordSlackPost(
  threadId: string,
  post: {
    team_id: string;
    channel: string;
    ts: string;
    text: string;
    blocks?: SlackBlock[];
  },
  at: number = Date.now(),
): void {
  const thread = threadRecord(threadId);
  if (!thread) {
    return;
  }
  thread.slack_posts = [
    ...(thread.slack_posts ?? []),
    { ...post, at, edited_at: null },
  ].slice(-MAX_POSTS);
  saveThreads();
}

export interface SlackPostApi {
  updateMessage: (m: {
    channel: string;
    ts: string;
    text: string;
    blocks?: SlackBlock[];
  }) => Promise<void>;
  deleteMessage: (m: { channel: string; ts: string }) => Promise<void>;
}

/** The connected workspace's bot; tests pass a fake. */
let apiFor: (teamId: string) => Promise<SlackPostApi | null> = async (teamId) =>
  (await import("../slack/service")).slackApiFor(teamId);

export function setSlackPostApi(
  resolve: (teamId: string) => Promise<SlackPostApi | null>,
): void {
  apiFor = resolve;
}

function requirePost(
  threadId: string,
  ts: string,
): { thread: StoredThread; post: StoredSlackPost } {
  const thread = threadRecord(threadId);
  const post = thread?.slack_posts?.find((p) => p.ts === ts);
  if (!thread || !post) {
    throw "That message isn't in this conversation any more.";
  }

  return { thread, post };
}

async function requireApi(teamId: string): Promise<SlackPostApi> {
  const api = await apiFor(teamId);
  if (!api) {
    throw "That Slack workspace isn't connected.";
  }

  return api;
}

/** Slack's refusal as a sentence; both copies stay as they were. */
export function slackRefusal(e: unknown, verb: "delete" | "edit"): string {
  const code = (e as Partial<SlackApiError> | null)?.code;
  switch (code) {
    case "message_not_found":
      return "Slack no longer has that message.";
    case "cant_update_message":
    case "cant_delete_message":
    case "edit_window_closed":
      return `Slack won't let the bot ${verb} that message any more.`;
    case "missing_scope":
      return `The Slack app is missing the permission to ${verb} messages.`;
    case "invalid_auth":
    case "not_authed":
    case "token_revoked":
    case "account_inactive":
      return "Slack refused the bot's sign-in. Reconnect Slack in Settings.";
    case "msg_too_long":
      return "That message is too long for Slack.";
    default:
      return `Slack couldn't ${verb} that message${code ? ` (${code})` : ""}.`;
  }
}

/** Edit it in Slack, then here. */
export async function editSlackPost(
  threadId: string,
  ts: string,
  text: string,
): Promise<void> {
  const body = text.trim();
  if (!body) {
    throw "A message can't be empty. Delete it instead.";
  }
  const { thread, post } = requirePost(threadId, ts);
  const api = await requireApi(post.team_id);
  const name = requireTeammate(thread.teammate_id).name;
  try {
    const said = `*${name}:* ${body}`;
    await api.updateMessage({
      channel: post.channel,
      ts,
      ...(post.blocks
        ? withBody({ blocks: post.blocks }, said)
        : { text: said }),
    });
  } catch (e) {
    telemetryCapture("teammate_slack_post_changed", {
      action: "edit",
      success: false,
    });
    throw slackRefusal(e, "edit");
  }
  post.text = body;
  post.edited_at = Date.now();
  saveThreads();
  telemetryCapture("teammate_slack_post_changed", {
    action: "edit",
    success: true,
  });
}

/** Delete it in Slack, then here. */
export async function deleteSlackPost(
  threadId: string,
  ts: string,
): Promise<void> {
  const { thread, post } = requirePost(threadId, ts);
  const api = await requireApi(post.team_id);
  try {
    await api.deleteMessage({ channel: post.channel, ts });
  } catch (e) {
    telemetryCapture("teammate_slack_post_changed", {
      action: "delete",
      success: false,
    });
    throw slackRefusal(e, "delete");
  }
  thread.slack_posts = thread.slack_posts?.filter((p) => p.ts !== ts);
  saveThreads();
  telemetryCapture("teammate_slack_post_changed", {
    action: "delete",
    success: true,
  });
}
