/**
 * An agent's conversation as the host folds it: the desktop-side shape, its
 * images as blob refs once stored, that desktop viewers page through and patch
 * with deltas. Phones get the narrower `RemoteMessage` mirror instead.
 */

import { z } from "zod";
import {
  AgentCapabilities,
  AgentSlashCommand,
  ConversationImage,
  ImageBlobRef,
} from "./agents";
import { ConversationQuote } from "./quote";
import { ForkReplayOp } from "./sessions";

export { ConversationQuote };

export const ConversationTokenUsage = z.object({
  cache_creation_input_tokens: z.number().optional(),
  cache_read_input_tokens: z.number().optional(),
  input_tokens: z.number(),
  output_tokens: z.number(),
});
export type ConversationTokenUsage = z.infer<typeof ConversationTokenUsage>;

export const ConversationToolResultBlock = z.union([
  z.object({
    source: z.object({
      /** Absent once the image is in the blob store: `ref` names it. */
      data: z.string().optional(),
      media_type: z.string(),
      ref: ImageBlobRef.optional(),
      type: z.literal("base64"),
    }),
    type: z.literal("image"),
  }),
  z.object({ text: z.string(), type: z.literal("text") }),
]);
export type ConversationToolResultBlock = z.infer<
  typeof ConversationToolResultBlock
>;

/**
 * A call launched with `run_in_background`: its tool_result only says it
 * started, so how it went arrives later as the CLI's task notification.
 */
export const ConversationBackgroundTask = z.object({
  /** How long it ran, once it settled. */
  durationMs: z.number().optional(),
  /** Epoch milliseconds. */
  startedAt: z.number(),
  status: z.enum(["completed", "failed", "running", "stopped"]),
});
export type ConversationBackgroundTask = z.infer<
  typeof ConversationBackgroundTask
>;

export interface ConversationToolCall {
  background?: ConversationBackgroundTask;
  /** What a Task/Agent call's subagent streamed. */
  children?: ConversationToolCallChild[];
  expired?: boolean;
  id: string;
  input: Record<string, unknown>;
  isError?: boolean;
  name: string;
  pendingPermission?: boolean;
  result?: ConversationToolResultBlock[] | string;
}

export type ConversationToolCallChild =
  | { kind: "text"; text: string }
  | { kind: "tool_use"; toolCall: ConversationToolCall };

export const ConversationToolCall: z.ZodType<ConversationToolCall> = z.lazy(
  () =>
    z.object({
      background: ConversationBackgroundTask.optional(),
      children: z.array(ConversationToolCallChild).optional(),
      expired: z.boolean().optional(),
      id: z.string(),
      input: z.record(z.string(), z.unknown()),
      isError: z.boolean().optional(),
      name: z.string(),
      pendingPermission: z.boolean().optional(),
      result: z
        .union([z.array(ConversationToolResultBlock), z.string()])
        .optional(),
    }),
);

export const ConversationToolCallChild: z.ZodType<ConversationToolCallChild> =
  z.lazy(() =>
    z.union([
      z.object({ kind: z.literal("text"), text: z.string() }),
      z.object({ kind: z.literal("tool_use"), toolCall: ConversationToolCall }),
    ]),
  );

export const ConversationMessageSource = z.object({
  kind: z.literal("mcp"),
  parentAgentId: z.string().optional(),
  parentLabel: z.string().optional(),
  tool: z.enum([
    "create_session",
    "parent_callback",
    "send_agent_message",
    "spawn_agent",
    "spawn_agents_batch",
  ]),
});
export type ConversationMessageSource = z.infer<
  typeof ConversationMessageSource
>;

/** Marks the divider where a chat moved from one runner to another. */
export const ConversationHandoff = z.object({
  fromAgentId: z.string(),
  fromRunner: z.string(),
  toRunner: z.string(),
});
export type ConversationHandoff = z.infer<typeof ConversationHandoff>;

/** Marks the message that handed a finished duty run to its teammate's conversation. */
export const ConversationDutyRun = z.object({
  automationId: z.string(),
  automationName: z.string(),
  runId: z.string(),
  status: z.enum(["failed", "succeeded"]),
});
export type ConversationDutyRun = z.infer<typeof ConversationDutyRun>;

/**
 * Why the agent took a turn nobody sent it: a background agent or command it
 * started finished, a check-in it scheduled came due, another agent wrote to
 * it, or something else the runner did not name.
 */
export const ConversationWakeReason = z.enum([
  "agent",
  "command",
  "task",
  "scheduled",
  "message",
  "other",
]);
export type ConversationWakeReason = z.infer<typeof ConversationWakeReason>;

/** Marks the divider at the start of a turn the agent took on its own. */
export const ConversationWake = z.object({ reason: ConversationWakeReason });
export type ConversationWake = z.infer<typeof ConversationWake>;

/** Marks a muted note ("Continuing at 14:00"): drawn like a divider, never as a reply. */
export const ConversationNote = z.object({
  kind: z.enum(["limit", "account", "info"]),
  /** A screen the note opens when clicked or tapped, such as `/teammates/:id`. */
  route: z.string().optional(),
});
export type ConversationNote = z.infer<typeof ConversationNote>;

const SettingFromTo = z.object({
  /** Null is the runner's or model's default. */
  from: z.string().nullable(),
  to: z.string().nullable(),
});

/**
 * Marks the divider where the chat's runner, model or effort changed between
 * turns. Model ids and effort levels are raw; runners are display names.
 */
export const ConversationSettingsChange = z.object({
  runner: z.object({ from: z.string(), to: z.string() }).optional(),
  model: SettingFromTo.optional(),
  effort: SettingFromTo.optional(),
});
export type ConversationSettingsChange = z.infer<
  typeof ConversationSettingsChange
>;

/** A message that was one of the runner's own slash commands (`/compact keep the plan`). */
export const ConversationCommand = z.object({
  /** Whatever followed the command's name. */
  args: z.string().optional(),
  name: z.string(),
});
export type ConversationCommand = z.infer<typeof ConversationCommand>;

/** A teammate a user message named by its `@handle`, as it was when sent. */
export const ConversationTeammateMention = z.object({
  handle: z.string(),
  teammateId: z.string(),
});
export type ConversationTeammateMention = z.infer<
  typeof ConversationTeammateMention
>;

export const ConversationMessage = z.object({
  author: z.string().optional(),
  authorUrl: z.string().optional(),
  change: ConversationSettingsChange.optional(),
  checkpointId: z.string().optional(),
  command: ConversationCommand.optional(),
  dutyRun: ConversationDutyRun.optional(),
  handoff: ConversationHandoff.optional(),
  id: z.string(),
  images: z.array(ConversationImage).optional(),
  note: ConversationNote.optional(),
  quote: ConversationQuote.optional(),
  role: z.enum(["assistant", "system", "user"]),
  source: ConversationMessageSource.optional(),
  textBlocks: z.array(z.string()),
  timestamp: z.number(),
  teammates: z.array(ConversationTeammateMention).optional(),
  tone: z.enum(["error", "warning"]).optional(),
  toolCalls: z.array(ConversationToolCall),
  usage: ConversationTokenUsage.optional(),
  wake: ConversationWake.optional(),
});
export type ConversationMessage = z.infer<typeof ConversationMessage>;

const ItemStatus = z.enum(["completed", "in_progress", "pending"]);

export const ConversationTodo = z.object({
  activeForm: z.string().optional(),
  content: z.string(),
  status: ItemStatus,
});
export type ConversationTodo = z.infer<typeof ConversationTodo>;

export const ConversationTask = z.object({
  activeForm: z.string().optional(),
  blockedBy: z.array(z.string()).optional(),
  blocks: z.array(z.string()).optional(),
  description: z.string().optional(),
  id: z.string(),
  metadata: z.record(z.string(), z.unknown()).optional(),
  owner: z.string().optional(),
  status: ItemStatus,
  subject: z.string(),
});
export type ConversationTask = z.infer<typeof ConversationTask>;

/** Everything about a conversation except its messages. */
export const AgentConversationMeta = z.object({
  capabilities: AgentCapabilities.nullable().optional(),
  contextWindow: z.number().optional(),
  /** The first user message's text, for a title before one is generated. */
  firstUserText: z.string().optional(),
  /** Replies the user might send next, suggested once a turn ends. */
  followUps: z.array(z.string()).optional(),
  lastEventType: z.string().optional(),
  model: z.string().optional(),
  pendingToolInput: z.record(z.string(), z.unknown()).nullable().optional(),
  pendingToolName: z.string().nullable().optional(),
  resuming: z.boolean().optional(),
  /** A Task/Agent call anywhere in the history is still working, in the foreground or the background. */
  runningSubagents: z.boolean().optional(),
  sessionId: z.string().optional(),
  slashCommands: z.array(AgentSlashCommand).optional(),
  taskOrder: z.array(z.string()).optional(),
  tasks: z.record(z.string(), ConversationTask).nullable().optional(),
  title: z.string().optional(),
  todos: z.array(ConversationTodo).nullable().optional(),
  tools: z.array(z.string()).optional(),
  totalCost: z.number().optional(),
  totalDuration: z.number().optional(),
  turnOpen: z.boolean().optional(),
  wakeCause: ConversationWakeReason.nullable().optional(),
  wakeTurnStart: z.number().nullable().optional(),
});
export type AgentConversationMeta = z.infer<typeof AgentConversationMeta>;

/**
 * A page of the raw history. `start` is the index of `messages[0]`; `epoch`
 * and `revision` line the page up with the deltas that follow it.
 */
export const AgentTranscriptPage = z.object({
  epoch: z.string(),
  messages: z.array(ConversationMessage),
  meta: AgentConversationMeta,
  revision: z.number().int().nonnegative(),
  start: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
});
export type AgentTranscriptPage = z.infer<typeof AgentTranscriptPage>;

/** One change to the history, addressed by raw index. */
export const AgentTranscriptOp = z.union([
  z.object({
    index: z.number().int().nonnegative(),
    message: ConversationMessage,
    op: z.enum(["append", "update"]),
  }),
  /** Only ever the last message, after a rewind or a clear. */
  z.object({
    id: z.string(),
    index: z.number().int().nonnegative(),
    op: z.literal("remove"),
  }),
]);
export type AgentTranscriptOp = z.infer<typeof AgentTranscriptOp>;

/**
 * What changed since `revision - 1`, pushed as `agent:transcript:<agentId>`.
 * `meta` holds only the fields that changed; null clears one. A viewer whose
 * revision isn't `revision - 1`, or whose epoch differs, refetches.
 */
export const AgentTranscriptDelta = z.object({
  agentId: z.string(),
  epoch: z.string(),
  meta: z
    .record(z.string(), z.unknown())
    .optional()
    .describe("Changed AgentConversationMeta fields; null clears one."),
  ops: z.array(AgentTranscriptOp),
  revision: z.number().int().positive(),
  total: z.number().int().nonnegative(),
});
export type AgentTranscriptDelta = Omit<
  z.infer<typeof AgentTranscriptDelta>,
  "meta"
> & {
  meta?: {
    [K in keyof AgentConversationMeta]?: AgentConversationMeta[K] | null;
  };
};

/**
 * The block an agent is still writing, pushed as `agent:draft:<agentId>` while
 * a reply streams. Never stored: the finished message replaces it. `text` is
 * what follows the first `offset` characters (UTF-16 units) of the block so far.
 */
export const AgentDraft = z.object({
  /** One per content block; a new id starts a new draft at offset 0. */
  id: z.string(),
  kind: z.enum(["text", "thinking"]),
  offset: z.number().int().nonnegative(),
  text: z.string(),
});
export type AgentDraft = z.infer<typeof AgentDraft>;

/** A draft update, or null once the block is done (finished, interrupted, exited). */
export const AgentDraftEvent = z.object({
  agentId: z.string(),
  draft: AgentDraft.nullable(),
});
export type AgentDraftEvent = z.infer<typeof AgentDraftEvent>;

/** What forking a chat at one of its messages needs from the whole history. */
export const AgentForkPoint = z.object({
  claudeSessionId: z.string().nullable(),
  model: z.string().optional(),
  /** Edits and writes up to the fork, to replay onto the fork's worktree. */
  replayOps: z.array(ForkReplayOp),
  timestampMs: z.number(),
  title: z.string().optional(),
  /** User turns up to and including the fork message. */
  turnNumber: z.number().int().nonnegative(),
});
export type AgentForkPoint = z.infer<typeof AgentForkPoint>;
