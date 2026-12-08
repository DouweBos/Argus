/**
 * Which live sessions are teammate conversations. A leaf: the agent service,
 * the idle sweep and the shell guard ask it without importing the teammate
 * service.
 */

export interface ThreadSessionRef {
  teammateId: string;
  threadId: string;
  /** Where the thread started; only the app's own chats are yours to be told about. */
  surface: "direct" | "handoff" | "linear" | "slack";
}

const bySession = new Map<string, ThreadSessionRef>();

export function threadSessionId(threadId: string): string {
  return `teammate-thread-${threadId}`;
}

export function registerThreadSession(
  sessionId: string,
  teammateId: string,
  threadId: string,
  surface: ThreadSessionRef["surface"] = "direct",
): void {
  bySession.set(sessionId, { teammateId, threadId, surface });
}

export function forgetThreadSession(sessionId: string): void {
  bySession.delete(sessionId);
}

export function teammateThreadForSession(
  sessionId: string | null | undefined,
): ThreadSessionRef | null {
  return (sessionId && bySession.get(sessionId)) || null;
}

/** Who said it, when not the engineer at this host. */
export interface ThreadMessageFrom {
  author?: string;
  authorUrl?: string;
}

type MessageListener = (
  threadId: string,
  text: string,
  from: ThreadMessageFrom,
  sessionId: string,
) => void;

let messageListener: MessageListener | null = null;

export function onThreadMessage(listener: MessageListener): void {
  messageListener = listener;
}

/** The agent service tells the thread what was said, for its title and anchor. */
export function noteThreadMessage(
  sessionId: string,
  text: string,
  from: ThreadMessageFrom = {},
): void {
  const thread = teammateThreadForSession(sessionId);
  if (thread && messageListener) {
    messageListener(thread.threadId, text, from, sessionId);
  }
  noteThreadTurn(sessionId, { kind: "started" });
}

/** How a thread's turn ended, as the agent service saw it. */
export type ThreadTurnEvent =
  | { kind: "exit"; code: number; intentional: boolean }
  | { kind: "result"; failed: boolean; text: string; resetsAt: number | null }
  | { kind: "started" };

let turnListener: ((threadId: string, event: ThreadTurnEvent) => void) | null =
  null;

export function onThreadTurn(
  listener: (threadId: string, event: ThreadTurnEvent) => void,
): void {
  turnListener = listener;
}

/** The agent service reports turn starts and ends so a failure can be kept. */
export function noteThreadTurn(
  sessionId: string,
  event: ThreadTurnEvent,
): void {
  const thread = teammateThreadForSession(sessionId);
  if (thread && turnListener) {
    turnListener(thread.threadId, event);
  }
}
