import { z } from "zod";

/** What a signal trigger can follow. */
export const SignalFollowKind = z.enum([
  "linear_issue",
  "linear_project",
  "pull_request",
  "slack_channel",
  "slack_thread",
]);
export type SignalFollowKind = z.infer<typeof SignalFollowKind>;

/** Where a followed item lives, as its source needs it. Only the keys for its kind are set. */
export const SignalFollowRef = z.object({
  /** Slack workspace. */
  team_id: z.string().optional(),
  /** Slack channel id. */
  channel: z.string().optional(),
  /** Slack channel name without `#`, for the title and the unreachable line. */
  channel_name: z.string().optional(),
  /** Slack thread's parent message. */
  thread_ts: z.string().optional(),
  /** GitHub `owner/name`. */
  repo: z.string().optional(),
  number: z.number().optional(),
  /** Linear issue key, e.g. `ENG-123`. */
  identifier: z.string().optional(),
  /** Linear project id. */
  project_id: z.string().optional(),
});
export type SignalFollowRef = z.infer<typeof SignalFollowRef>;

/** One item a signal trigger follows. The host owns the list; editors never send it. */
export const SignalFollow = z.object({
  id: z.string(),
  kind: SignalFollowKind,
  url: z.string(),
  /** The thread's first line, `#channel`, or the PR, issue or project title. */
  title: z.string(),
  /** One line on why it is followed, e.g. "feedback on the new checkout flow". */
  reason: z.string(),
  /** A pull request's feature terms, searched for in Slack. Empty for the rest. */
  feature_terms: z.array(z.string()),
  /** The follow this one was derived from (a PR's linked issue or its project); it ends with it. */
  parent_id: z.string().nullable(),
  /** "via #1234": what it was derived from, as the row says it. */
  via: z.string().nullable(),
  added_at: z.number(),
  /** Null follows with no end. */
  ends_at: z.number().nullable(),
  /** Set once it ended; an ended follow is kept 30 days, then dropped. */
  ended_at: z.number().nullable(),
  /** Why Argus can't see it right now, e.g. "Argus isn't in #checkout". */
  unreachable: z.string().nullable(),
  ref: SignalFollowRef,
});
export type SignalFollow = z.infer<typeof SignalFollow>;
