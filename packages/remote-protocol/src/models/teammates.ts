import { z } from "zod";
import {
  Automation,
  AutomationGuardrails,
  AutonomyLevel,
  CreateAutomationInput,
} from "./automations";

export const TeammateColor = z.enum([
  "blue",
  "green",
  "orange",
  "pink",
  "purple",
  "red",
  "teal",
  "yellow",
]);
export type TeammateColor = z.infer<typeof TeammateColor>;

export const TeammateSymbol = z.enum([
  "wrench",
  "eye",
  "tray",
  "shippingbox",
  "doc",
  "ant",
  "calendar",
  "leaf",
  "sparkles",
  "bolt",
  "magnifyingglass",
  "person",
]);
export type TeammateSymbol = z.infer<typeof TeammateSymbol>;

export const TeammateAvatar = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("initials") }),
  z.object({ kind: z.literal("symbol"), symbol: TeammateSymbol }),
]);
export type TeammateAvatar = z.infer<typeof TeammateAvatar>;

/** One project where a teammate works at its own level instead of its default. */
export const TeammateProjectAutonomy = z.object({
  repo_root: z.string(),
  autonomy: AutonomyLevel,
});
export type TeammateProjectAutonomy = z.infer<typeof TeammateProjectAutonomy>;

/** A named, long-lived agent whose duties are automations. */
export const Teammate = z.object({
  id: z.string(),
  name: z.string(),
  /** Unique slug for @mentions and the project settings' disabled list. */
  handle: z.string(),
  tagline: z.string(),
  color: TeammateColor,
  avatar: TeammateAvatar,
  /** Off: no duty fires and no surface answers. Direct chat still works. */
  enabled: z.boolean(),
  scope: z.object({ repo_roots: z.array(z.string()) }),
  source_ids: z.array(z.string()),
  /** A ceiling over every duty and the conversation. */
  autonomy: AutonomyLevel.nullable(),
  /** Replaces `autonomy` in these projects, higher or lower. Absent from older hosts. */
  project_autonomy: z.array(TeammateProjectAutonomy).optional(),
  guardrails: AutomationGuardrails,
  runner: z.string().nullable(),
  model: z.string().nullable(),
  claude_account_id: z.string().nullable(),
  template_id: z.string().nullable(),
  seeded_soul_hash: z.string().nullable(),
  created_at: z.number(),
  updated_at: z.number(),
});
export type Teammate = z.infer<typeof Teammate>;

export const CreateTeammateInput = z.object({
  name: z.string(),
  handle: z.string().optional(),
  tagline: z.string().optional(),
  color: TeammateColor.optional(),
  avatar: TeammateAvatar.optional(),
  enabled: z.boolean().optional(),
  scope: z.object({ repo_roots: z.array(z.string()) }).optional(),
  source_ids: z.array(z.string()).optional(),
  autonomy: AutonomyLevel.nullish(),
  project_autonomy: z.array(TeammateProjectAutonomy).optional(),
  guardrails: AutomationGuardrails.partial().optional(),
  runner: z.string().nullish(),
  model: z.string().nullish(),
  claude_account_id: z.string().nullish(),
  soul: z.string().optional(),
});
export type CreateTeammateInput = z.infer<typeof CreateTeammateInput>;

export const UpdateTeammateInput = Teammate.omit({
  created_at: true,
  id: true,
  seeded_soul_hash: true,
  template_id: true,
  updated_at: true,
}).partial();
export type UpdateTeammateInput = z.infer<typeof UpdateTeammateInput>;

/** Fields an update can set back to null: inherit the app's default. */
export const TeammateClearableField = z.enum([
  "autonomy",
  "claude_account_id",
  "model",
  "runner",
]);
export type TeammateClearableField = z.infer<typeof TeammateClearableField>;

/** Why a conversation's last turn stopped short. */
export const TeammateThreadFailureKind = z.enum([
  "auth",
  "crashed",
  "error",
  "interrupted",
  "limit",
]);
export type TeammateThreadFailureKind = z.infer<
  typeof TeammateThreadFailureKind
>;

export const TeammateThreadFailure = z.object({
  kind: TeammateThreadFailureKind,
  /** One short sentence, ready to show. */
  reason: z.string(),
  at: z.number(),
  /** When a spent usage limit resets, epoch ms, when the runner said. */
  resets_at: z.number().nullable(),
});
export type TeammateThreadFailure = z.infer<typeof TeammateThreadFailure>;

/** The message a side thread started from, which it hangs under in the conversation. */
export const TeammateThreadAnchor = z.object({
  text: z.string(),
  /** Who said it; null for the engineer at this host. */
  author: z.string().nullable(),
  /** The Slack message or Linear comment it came from. */
  author_url: z.string().nullable(),
  at: z.number(),
});
export type TeammateThreadAnchor = z.infer<typeof TeammateThreadAnchor>;

/** A reply the teammate posted into the thread's Slack thread. */
export const TeammateSlackPost = z.object({
  /** Slack's id for the message; edits and deletes name it. */
  ts: z.string(),
  /** As posted, without the teammate's name in front. */
  text: z.string(),
  at: z.number(),
  edited_at: z.number().nullable(),
});
export type TeammateSlackPost = z.infer<typeof TeammateSlackPost>;

/** One conversation with a teammate. */
export const TeammateThread = z.object({
  id: z.string(),
  teammate_id: z.string(),
  /** Where it started: the app, Slack, a Linear comment, or another teammate. */
  surface: z.enum(["direct", "handoff", "linear", "slack"]),
  /** The first thing said in it, trimmed. */
  title: z.string(),
  /** Stable across restarts; open the thread before talking to it. */
  agent_id: z.string(),
  created_at: z.number(),
  last_opened_at: z.number(),
  /** Either side last said something; order the list by it. Absent from older hosts. */
  last_message_at: z.number().optional(),
  /** What either side said last, plain text, trimmed; what the teammates list previews. Absent from older hosts. */
  last_message: z.string().optional(),
  archived: z.boolean(),
  /** Why the last turn stopped short; absent or null when it didn't. */
  failure: TeammateThreadFailure.nullish(),
  /** The teammate's one chat: what the app opens and where duty reports land. Absent from older hosts. */
  main: z.boolean().optional(),
  /** The message that started it; null until someone said something. Absent from older hosts. */
  anchor: TeammateThreadAnchor.nullish(),
  /** Messages after the anchor, either way. Absent from older hosts. */
  reply_count: z.number().int().optional(),
  /** Something came in that nobody has read. Absent from older hosts. */
  unread: z.boolean().optional(),
  /** What the teammate posted into its Slack thread, oldest first. Absent from older hosts. */
  slack_posts: z.array(TeammateSlackPost).optional(),
});
export type TeammateThread = z.infer<typeof TeammateThread>;

/** One row of the teammates list. */
export const TeammateSummary = z.object({
  teammate: Teammate,
  duty_count: z.number(),
  /** Newest duty run's start, epoch ms. */
  last_run_at: z.number().nullable(),
  /** A duty has a report nobody has read. */
  has_unread_report: z.boolean(),
  /** The conversation touched last. Absent from older hosts. */
  latest_thread: TeammateThread.nullish(),
  /** A duty run is queued or in flight. Absent from older hosts. */
  working: z.boolean().optional(),
  /** The duty that run belongs to, by name. Absent from older hosts. */
  working_duty: z.string().nullish(),
});
export type TeammateSummary = z.infer<typeof TeammateSummary>;

export const TeammateDetail = z.object({
  teammate: Teammate,
  /** `SOUL.md` as it is on disk. */
  soul: z.string(),
  duties: z.array(Automation),
  memory_count: z.number(),
});
export type TeammateDetail = z.infer<typeof TeammateDetail>;

export const TeammateTemplate = z.object({
  id: z.string(),
  name: z.string(),
  handle: z.string(),
  tagline: z.string(),
  color: TeammateColor,
  avatar: TeammateAvatar,
  soul: z.string(),
  autonomy: AutonomyLevel,
  source_ids: z.array(z.string()),
  requires: z.array(z.enum(["github", "gitlab", "linear", "slack"])),
  duties: z.array(CreateAutomationInput),
});
export type TeammateTemplate = z.infer<typeof TeammateTemplate>;

export const OpenedTeammateThread = z.object({
  thread: TeammateThread,
  agent_id: z.string(),
  session_id: z.string(),
});
export type OpenedTeammateThread = z.infer<typeof OpenedTeammateThread>;
