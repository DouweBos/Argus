/**
 * What happened on a followed item since its cursor. Each follow keeps its
 * own cursor (epoch ms of the newest thing seen), starting at the moment it
 * was added, so nothing from before then ever fires.
 */

import type { FollowEventKind, SignalEvent, WorkItem } from "../types";
import type { SignalFollow } from "@argus/remote-protocol";
import { freshLinearApi } from "../../integrations/service";
import { gh } from "../sources/github";
import { issueToWorkItem } from "../sources/linear";
import { LINEAR_NOT_CONNECTED, slackChannelReach } from "./resolve";

export interface FollowPoll {
  events: SignalEvent[];
  /** Null once it can be seen again. */
  unreachable: string | null;
  /** Epoch ms of the newest thing seen; unchanged when nothing new came. */
  cursor: number;
}

/** Which event a follow's kind produces. */
export const FOLLOW_EVENT_FOR: Record<SignalFollow["kind"], FollowEventKind> = {
  slack_thread: "thread_reply",
  slack_channel: "channel_message",
  pull_request: "pr_comment",
  linear_issue: "issue_comment",
  linear_project: "project_issue",
};

const slackMs = (ts: string) => Math.floor(Number(ts) * 1000);
const slackOldest = (ms: number) => (ms / 1000).toFixed(6);

const SOURCE_FOR: Record<SignalFollow["kind"], string> = {
  slack_thread: "slack",
  slack_channel: "slack",
  pull_request: "github",
  linear_issue: "linear",
  linear_project: "linear",
};

const ITEM_KIND_FOR: Record<SignalFollow["kind"], WorkItem["kind"]> = {
  slack_thread: "task",
  slack_channel: "task",
  pull_request: "pull_request",
  linear_issue: "issue",
  linear_project: "task",
};

function item(
  follow: SignalFollow,
  body: string,
  at: number,
  url = follow.url,
): WorkItem {
  return {
    source_id: SOURCE_FOR[follow.kind],
    external_id: follow.title,
    url,
    title: follow.title,
    body,
    state: "open",
    assignee: null,
    labels: [],
    priority: null,
    updated_at: at,
    kind: ITEM_KIND_FOR[follow.kind],
    repo_root: null,
  };
}

function event(
  follow: SignalFollow,
  key: string,
  at: number,
  comment: { author: string; body: string; url: string },
  url?: string,
): SignalEvent {
  return {
    kind: FOLLOW_EVENT_FOR[follow.kind],
    key: `${FOLLOW_EVENT_FOR[follow.kind]}:${follow.id}:${key}`,
    item: item(follow, comment.body, at, url),
    detail: { comment, follow_id: follow.id },
  };
}

async function pollSlack(
  follow: SignalFollow,
  cursor: number,
): Promise<FollowPoll> {
  const reach = await slackChannelReach(follow.ref);
  if (!reach.api || reach.unreachable) {
    return { events: [], unreachable: reach.unreachable, cursor };
  }
  const channel = follow.ref.channel ?? "";
  const messages =
    follow.kind === "slack_thread"
      ? (
          await reach.api.threadReplies(
            channel,
            follow.ref.thread_ts ?? "",
            200,
          )
        ).filter((m) => m.ts !== follow.ref.thread_ts)
      : await reach.api.channelHistory(channel, slackOldest(cursor), 100);
  const fresh = messages.filter((m) => !m.bot && slackMs(m.ts) > cursor);
  const events = fresh.map((m) =>
    event(follow, m.ts, slackMs(m.ts), {
      author: m.user ? `<@${m.user}>` : "Someone",
      body: m.text,
      url: follow.url,
    }),
  );

  return {
    events,
    unreachable: null,
    cursor: Math.max(cursor, ...fresh.map((m) => slackMs(m.ts))),
  };
}

interface GhComment {
  id: number;
  body?: string | null;
  html_url?: string;
  user?: { login?: string } | null;
  created_at?: string;
  submitted_at?: string;
  state?: string;
}

async function ghList(path: string): Promise<GhComment[] | null> {
  const out = await gh(["api", path]);
  if (out === null) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(out);

    return Array.isArray(parsed) ? (parsed as GhComment[]) : [];
  } catch {
    return [];
  }
}

async function pollPullRequest(
  follow: SignalFollow,
  cursor: number,
): Promise<FollowPoll> {
  const { repo = "", number = 0 } = follow.ref;
  const since = new Date(cursor).toISOString();
  const [comments, reviewComments, reviews] = await Promise.all([
    ghList(
      `repos/${repo}/issues/${number}/comments?since=${since}&per_page=100`,
    ),
    ghList(
      `repos/${repo}/pulls/${number}/comments?since=${since}&per_page=100`,
    ),
    ghList(`repos/${repo}/pulls/${number}/reviews?per_page=100`),
  ]);
  if (comments === null && reviews === null) {
    return { events: [], unreachable: "PR not found", cursor };
  }
  const all = [
    ...(comments ?? []),
    ...(reviewComments ?? []),
    ...(reviews ?? []),
  ]
    .map((c) => ({ c, at: Date.parse(c.submitted_at ?? c.created_at ?? "") }))
    .filter(
      ({ c, at }) =>
        at > cursor && (c.body?.trim() || c.state === "CHANGES_REQUESTED"),
    );
  const events = all.map(({ c, at }) =>
    event(follow, String(c.id), at, {
      author: c.user?.login ?? "Someone",
      body: c.body?.trim() || "Requested changes",
      url: c.html_url ?? follow.url,
    }),
  );

  return {
    events,
    unreachable: null,
    cursor: Math.max(cursor, ...all.map((a) => a.at)),
  };
}

/** Linear's state types for an issue nobody needs to look at any more. */
const CLOSED_STATES = new Set(["canceled", "completed"]);

async function pollLinear(
  follow: SignalFollow,
  cursor: number,
  openOnly: boolean,
): Promise<FollowPoll> {
  const api = await freshLinearApi();
  if (!api) {
    return { events: [], unreachable: LINEAR_NOT_CONNECTED, cursor };
  }
  const since = new Date(cursor).toISOString();
  if (follow.kind === "linear_issue") {
    const comments = await api.issueCommentsSince(
      follow.ref.identifier ?? "",
      since,
    );
    const fresh = comments.filter((c) => c.createdAt > cursor);

    return {
      events: fresh.map((c) =>
        event(follow, c.id, c.createdAt, {
          author: c.author,
          body: c.body,
          url: c.url ?? follow.url,
        }),
      ),
      unreachable: null,
      cursor: Math.max(cursor, ...fresh.map((c) => c.createdAt)),
    };
  }
  const project = await api.projectIssuesSince(
    follow.ref.project_id ?? "",
    since,
  );
  if (!project) {
    return { events: [], unreachable: "Project not found", cursor };
  }
  const fresh = project.issues.filter(
    (i) =>
      i.createdAt > cursor && !(openOnly && CLOSED_STATES.has(i.state.type)),
  );

  return {
    events: fresh.map((issue) => ({
      kind: "project_issue" as const,
      key: `project_issue:${follow.id}:${issue.identifier}`,
      item: issueToWorkItem(issue),
      detail: { follow_id: follow.id },
    })),
    unreachable: null,
    cursor: Math.max(cursor, ...fresh.map((i) => i.createdAt)),
  };
}

/**
 * New events on one follow. A source that fails says nothing new rather than
 * failing the poll. `openOnly` leaves out a project's closed issues, for a
 * look back.
 */
export async function pollFollow(
  follow: SignalFollow,
  cursor: number,
  { openOnly = false }: { openOnly?: boolean } = {},
): Promise<FollowPoll> {
  try {
    switch (follow.kind) {
      case "slack_channel":
      case "slack_thread":
        return await pollSlack(follow, cursor);
      case "pull_request":
        return await pollPullRequest(follow, cursor);
      case "linear_issue":
      case "linear_project":
        return await pollLinear(follow, cursor, openOnly);
    }
  } catch {
    return { events: [], unreachable: follow.unreachable, cursor };
  }
}
