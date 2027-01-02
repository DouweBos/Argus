import { z } from "zod";
import { ConversationQuote } from "./quote";

/** Lifecycle state of an agent process. */
export const AgentStatusValue = z.enum([
  "error",
  "idle",
  "requires_action",
  "running",
  "stopped",
]);
export type AgentStatusValue = z.infer<typeof AgentStatusValue>;

export const AgentSlashCommand = z.object({
  /** Hint for arguments (e.g. "<file>", ""). */
  argumentHint: z.string(),
  /** Description of what the command does. */
  description: z.string(),
  /** Command name without leading slash. */
  name: z.string(),
});
export type AgentSlashCommand = z.infer<typeof AgentSlashCommand>;

export const AgentModelInfo = z.object({
  description: z.string(),
  displayName: z.string(),
  /** The model id an alias (`opus`, `default`) currently runs. */
  resolvedModel: z.string().optional(),
  supportedEffortLevels: z.array(z.string()).optional(),
  supportsEffort: z.boolean().optional(),
  supportsFastMode: z.boolean().optional(),
  value: z.string(),
});
export type AgentModelInfo = z.infer<typeof AgentModelInfo>;

/** A subagent type the CLI can dispatch to. */
export const AgentSubagentInfo = z.object({
  description: z.string(),
  model: z.string().optional(),
  name: z.string(),
});
export type AgentSubagentInfo = z.infer<typeof AgentSubagentInfo>;

export const AgentAccountInfo = z.object({
  apiProvider: z.string().optional(),
  email: z.string().optional(),
  organization: z.string().optional(),
  subscriptionType: z.string().optional(),
});
export type AgentAccountInfo = z.infer<typeof AgentAccountInfo>;

/** What the CLI reports in its initialize handshake. */
export const AgentCapabilities = z.object({
  account: AgentAccountInfo,
  agents: z.array(AgentSubagentInfo),
  available_output_styles: z.array(z.string()),
  commands: z.array(AgentSlashCommand),
  models: z.array(AgentModelInfo),
  output_style: z.string(),
});
export type AgentCapabilities = z.infer<typeof AgentCapabilities>;

/** What a start composer offers before its agent exists. */
export const StartOptions = z.object({
  models: z.array(AgentModelInfo),
  slashCommands: z.array(AgentSlashCommand),
});
export type StartOptions = z.infer<typeof StartOptions>;

/** A live agent, as the host reports it. */
export const AgentInfo = z.object({
  agent_id: z.string(),
  /**
   * Initialize-response capabilities captured during the CLI handshake.
   * Returned inline so the client has them immediately on `start_agent` — the
   * async `agent:capabilities` event can fire before listeners are wired up.
   */
  capabilities: AgentCapabilities.nullish(),
  /** Unix ms timestamp when the agent session was created. */
  created_at: z.number(),
  /**
   * Model id the agent is running with (variant suffixes like `[1m]` preserved),
   * or null if the CLI default was used.
   */
  model: z.string().nullable(),
  /** Agent that spawned this one (null for user-initiated agents). */
  parent_agent_id: z.string().nullable(),
  /** Resumed automatically when the host restarts. Absent on older hosts. */
  pinned: z.boolean().optional(),
  /**
   * Runner this agent is bound to. Inherited from the session at spawn, then
   * switchable per agent until its first prompt.
   */
  runner_id: z.string(),
  session_id: z.string(),
  status: AgentStatusValue,
});
export type AgentInfo = z.infer<typeof AgentInfo>;

/** An image sent with a prompt. */
export const ImageAttachment = z.object({
  /** Base64-encoded image data (no data-URL prefix). */
  data: z.string(),
  /** MIME type, e.g. "image/png", "image/jpeg". */
  media_type: z.string(),
});
export type ImageAttachment = z.infer<typeof ImageAttachment>;

/**
 * An image kept in a project's chat blob store instead of inline: its sha256
 * names the blob, and `chat_image_get` / `agents.chat_image` serve the bytes.
 */
export const ImageBlobRef = z.object({
  /** Lowercase hex sha256 of the image bytes. */
  sha256: z.string(),
  /** Size of the image bytes. */
  bytes: z.number().int().nonnegative(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
});
export type ImageBlobRef = z.infer<typeof ImageBlobRef>;

/** An image in a conversation: inline `data` while it's being sent, a `ref` once stored. */
export const ConversationImage = z.object({
  /** Base64-encoded image data (no data-URL prefix); absent once stored. */
  data: z.string().optional(),
  media_type: z.string(),
  ref: ImageBlobRef.optional(),
});
export type ConversationImage = z.infer<typeof ConversationImage>;

/** Bytes of a stored chat image, sent in pieces so a big screenshot fits a gateway frame. */
export const ChatImageChunk = z.object({
  /** Base64 of `bytes[offset, offset + length)`. */
  data: z.string(),
  media_type: z.string(),
  /** Size of the whole image. */
  bytes: z.number().int().nonnegative(),
  offset: z.number().int().nonnegative(),
});
export type ChatImageChunk = z.infer<typeof ChatImageChunk>;

/** Why the host won't serve an image an agent names by path; the apps show "Image not available". */
export const LocalImageRefusal = z.enum([
  "not_absolute",
  "missing",
  "outside_roots",
  "not_image",
  "too_large",
  "not_shown",
  "changed",
]);
export type LocalImageRefusal = z.infer<typeof LocalImageRefusal>;

/**
 * Bytes of an image file an agent shows in its message, in pieces like
 * `ChatImageChunk`. `version` changes with the file's mtime and size.
 */
export const LocalImageChunk = ChatImageChunk.extend({
  version: z.string(),
  /** The caller's `version` still matches: no data, keep what it has. */
  unchanged: z.boolean().optional(),
});
export type LocalImageChunk = z.infer<typeof LocalImageChunk>;

/** An image attached to a queued message, as the host stores it. */
export const QueuedImage = ImageAttachment;
export type QueuedImage = ImageAttachment;

/** A message waiting for an agent's current turn to end. */
export const QueuedMessage = z.object({
  /** Who queued it, when a huddle guest rather than the engineer did. */
  author: z.string().optional(),
  /** The Slack message or Linear comment it came from, when it did. */
  author_url: z.string().optional(),
  /** What the clients show, when it differs from `text`. */
  display_text: z.string().optional(),
  /** An agent or a duty run wrote it, not a person: it gets no teammate-mention note. */
  from_agent: z.boolean().optional(),
  id: z.string(),
  images: z.array(QueuedImage).optional(),
  queued_at: z.number(),
  /** The earlier message it replies to; `text` already carries it quoted. */
  quote: ConversationQuote.optional(),
  /** What gets sent to the agent — may carry a preamble the user never typed. */
  text: z.string(),
});
export type QueuedMessage = z.infer<typeof QueuedMessage>;

/** A snapshot of a session worktree, restorable from a chat message. */
export const Checkpoint = z.object({
  createdAt: z.number(),
  /** True when there were uncommitted changes at snapshot time. */
  hasChanges: z.boolean(),
  id: z.string(),
  /** Commit SHA of the snapshot (stash-style commit, or HEAD when clean). */
  sha: z.string(),
});
export type Checkpoint = z.infer<typeof Checkpoint>;

/** One agent turn on a session's timeline, with what it changed. */
export const TimelineTurn = z.object({
  additions: z.number().int(),
  agentId: z.string(),
  /** The agent's chat title; null before one is generated. */
  agentTitle: z.string().nullable(),
  /** False once the checkpoint is gone: nothing to diff or restore. */
  available: z.boolean(),
  checkpointId: z.string(),
  deletions: z.number().int(),
  files: z.number().int(),
  /** False while it runs, or when no end was recorded and no turn followed. */
  finished: z.boolean(),
  /** 1-based, oldest first, across every agent in the session. */
  number: z.number().int().positive(),
  /** The prompt's first line, cut short. */
  prompt: z.string(),
  timestamp: z.number(),
});
export type TimelineTurn = z.infer<typeof TimelineTurn>;

/** The files put back to where a turn ended. */
export const TimelineRestore = z.object({
  /** Only the latest restore, once, and before another turn starts. */
  canUndo: z.boolean(),
  checkpointId: z.string(),
  id: z.string(),
  timestamp: z.number(),
  turnNumber: z.number().int(),
  undoneAt: z.number().nullable(),
});
export type TimelineRestore = z.infer<typeof TimelineRestore>;

export const SessionTimeline = z.object({
  /** An agent in the session is mid-turn, so restoring is refused. */
  busy: z.boolean(),
  restores: z.array(TimelineRestore),
  /** Oldest first. */
  turns: z.array(TimelineTurn),
});
export type SessionTimeline = z.infer<typeof SessionTimeline>;

/** Lines an agent's edit tool call wrote, or a person edited since. 1-based, inclusive. */
export const AttributedRange = z.object({
  author: z.enum(["agent", "human"]),
  end: z.number().int().positive(),
  start: z.number().int().positive(),
});
export type AttributedRange = z.infer<typeof AttributedRange>;

export const FileLineAttribution = z.object({
  path: z.string(),
  ranges: z.array(AttributedRange),
});
export type FileLineAttribution = z.infer<typeof FileLineAttribution>;

/** Who wrote the marked lines of a session's files, as the worktree has them now. */
export const LineAttribution = z.object({
  /** Files with at least one marked line, by path. */
  files: z.array(FileLineAttribution),
});
export type LineAttribution = z.infer<typeof LineAttribution>;

/** Lightweight summary stored in the history index — enough for list rendering. */
export const ChatHistoryEntry = z.object({
  /** Agent that produced this conversation — absent on older records. */
  agentId: z.string().optional(),
  /** Argus session the agent ran in — absent on older records. */
  argusSessionId: z.string().optional(),
  createdAt: z.number(),
  /** Effort it last ran with, so a resume keeps it — absent on older records. */
  effort: z.string().optional(),
  endedAt: z.number(),
  id: z.string(),
  /** Set when the chat was read in from another app's history, not run here. */
  importedFrom: z.enum(["claude_code"]).optional(),
  messageCount: z.number(),
  model: z.string().optional(),
  /** Agent that spawned this one — absent on older records. */
  parentAgentId: z.string().optional(),
  /** Permission mode it last ran with, so a resume keeps it — absent on older records. */
  permissionMode: z.string().optional(),
  /** Pinned: resumed automatically when the host restarts. */
  pinned: z.boolean().optional(),
  /**
   * Runner that produced the conversation — absent on older records. Resuming
   * re-binds the new agent to it.
   */
  runnerId: z.string().optional(),
  sessionBranch: z.string(),
  sessionDescription: z.string(),
  sessionId: z.string(),
  title: z.string(),
  totalCost: z.number().optional(),
  totalDuration: z.number().optional(),
});
export type ChatHistoryEntry = z.infer<typeof ChatHistoryEntry>;

/** Full saved conversation (entry metadata + messages the client serialised). */
export const SavedConversation = ChatHistoryEntry.extend({
  messages: z.array(z.unknown()),
});
export type SavedConversation = z.infer<typeof SavedConversation>;

export const ChatExportFormat = z.enum(["json", "markdown"]);
export type ChatExportFormat = z.infer<typeof ChatExportFormat>;

/** A chat rendered as a file to save or share. */
export const ChatExport = z.object({
  /** From the chat's title, with the format's extension. */
  fileName: z.string(),
  content: z.string(),
});
export type ChatExport = z.infer<typeof ChatExport>;

/** A single snippet from a message that matched a search query. */
export const ChatHistoryMessageMatch = z.object({
  /** Index of the match end (exclusive) within `snippet`. */
  matchEnd: z.number(),
  /** Index of the match start within `snippet`. */
  matchStart: z.number(),
  /** Position of the message in the conversation. */
  messageIndex: z.number(),
  role: z.enum(["assistant", "system", "user"]),
  /** A short excerpt of the message text around the first match. */
  snippet: z.string(),
});
export type ChatHistoryMessageMatch = z.infer<typeof ChatHistoryMessageMatch>;

export const ChatHistorySearchResult = z.object({
  entry: ChatHistoryEntry,
  /** Matches inside message text blocks (capped per entry). */
  messageMatches: z.array(ChatHistoryMessageMatch),
  /** True when the query matches title / branch / model / description. */
  metaMatch: z.boolean(),
});
export type ChatHistorySearchResult = z.infer<typeof ChatHistorySearchResult>;

/** What a client says an agent notification is; the host derives its actions. */
export const AgentNotificationInput = z.object({
  agent_id: z.string().nullable(),
  body: z.string(),
  kind: z.enum(["failed", "finished", "permission", "push"]),
  session_id: z.string().nullable(),
  title: z.string(),
  /** The tool being requested — decides which quick actions make sense. */
  tool_name: z.string().nullable(),
  /** The prompt to answer. Only meaningful for `kind: "permission"`. */
  tool_use_id: z.string().nullable(),
});
export type AgentNotificationInput = z.infer<typeof AgentNotificationInput>;
