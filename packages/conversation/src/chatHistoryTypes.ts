/** The shapes of saved chats, shared by the history index and its on-disk parts. */

/** Lightweight summary stored in the index — enough for list rendering. */
export interface ChatHistoryEntry {
  id: string;
  sessionId: string;
  /** Agent that produced this conversation — absent on records saved before
   *  the field existed. Lets callers tell a finished chat from a live one. */
  agentId?: string;
  /** Agent that spawned this one, and the Argus session it ran in — absent
   *  on older records. Lets an orchestrator find its children after a crash. */
  parentAgentId?: string;
  argusSessionId?: string;
  title: string;
  sessionBranch: string;
  sessionDescription: string;
  model?: string;
  /** Runner that produced the conversation — absent on older records.
   *  Resuming re-binds the new agent to it; a transcript belongs to the
   *  gateway that wrote it. */
  runnerId?: string;
  /** Permission mode and effort it last ran with, so a resume keeps them. Absent on older records. */
  permissionMode?: string;
  effort?: string;
  totalCost?: number;
  totalDuration?: number;
  /** Set when the chat was read in from another app's history, not run here. */
  importedFrom?: "claude_code";
  /** Derived from the pins when listed; never stored. */
  pinned?: boolean;
  messageCount: number;
  createdAt: number;
  endedAt: number;
}

/** Full saved conversation (entry metadata + messages). */
export interface SavedConversation extends ChatHistoryEntry {
  messages: unknown[];
}

/** On disk only, never sent to a client. */
export interface StoredConversation extends SavedConversation {
  /** How far into the agent daemon's stdout log these messages go; a reattach replays from here. */
  agentdOffset?: number;
}
