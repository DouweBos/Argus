/**
 * Turns the agent took with nobody sending it anything: a background agent or
 * command it started finished, a check-in it scheduled came due, another agent
 * wrote to it. The runner's stream never carries the message that woke it, so
 * the transcript gets a divider saying why instead of a turn out of nowhere.
 */

import type {
  AgentConversation,
  ConversationMessage,
  ConversationWakeReason,
} from "./types";

const LABELS: Record<ConversationWakeReason, string> = {
  agent: "A background agent finished",
  command: "A background command finished",
  task: "A background task finished",
  scheduled: "Scheduled check-in",
  message: "Message from another agent",
  other: "Picked back up on its own",
};

/** What kind of work a settled background call was. */
export function wakeReasonForCall(name: string): ConversationWakeReason {
  if (name === "Agent" || name === "Task") {
    return "agent";
  }

  return name === "Bash" || name === "Monitor" ? "command" : "task";
}

/** The runner's own name for why it started a turn, as a reason; null for a turn someone sent. */
export function wakeReasonFromOrigin(
  kind: string | undefined,
): ConversationWakeReason | null {
  const k = kind?.toLowerCase() ?? "";
  if (!k || k === "sdk" || k === "user") {
    return null;
  }
  if (k.includes("task")) {
    return "task";
  }
  if (/schedul|wakeup|loop|cron/.test(k)) {
    return "scheduled";
  }

  return /peer|message/.test(k) ? "message" : "other";
}

function wakeRow(reason: ConversationWakeReason): ConversationMessage {
  return {
    id: crypto.randomUUID(),
    role: "system",
    textBlocks: [LABELS[reason]],
    toolCalls: [],
    timestamp: Date.now(),
    wake: { reason },
  };
}

/** Whether nobody sent the turn that is starting: the last thing in the chat isn't the user's. */
function unsent(existing: AgentConversation): boolean {
  return existing.messages.at(-1)?.role !== "user";
}

/** The runner went to work. A turn nobody sent is marked now when its cause is known, else remembered. */
export function onTurnRunning(existing: AgentConversation): AgentConversation {
  if (existing.turnOpen) {
    return existing;
  }
  const opened = { ...existing, turnOpen: true };
  if (existing.resuming || !unsent(existing)) {
    return opened;
  }
  if (existing.wakeCause) {
    return {
      ...opened,
      messages: [...existing.messages, wakeRow(existing.wakeCause)],
      wakeCause: null,
    };
  }

  return { ...opened, wakeTurnStart: existing.messages.length };
}

/** A background call settled between turns: the next turn nobody sends is its doing. */
export function onTaskSettled(
  existing: AgentConversation,
  callName: string | undefined,
): AgentConversation {
  if (existing.turnOpen || !callName) {
    return existing;
  }

  return { ...existing, wakeCause: wakeReasonForCall(callName) };
}

/** The turn ended. One the runner says it started itself gets its divider where it began. */
export function onTurnResult(
  existing: AgentConversation,
  originKind: string | undefined,
): AgentConversation {
  const reason = wakeReasonFromOrigin(originKind);
  const start = existing.wakeTurnStart;
  const settled = { ...existing, wakeCause: null, wakeTurnStart: null };
  if (!reason || start == null || start > existing.messages.length) {
    return settled;
  }
  const messages = [...existing.messages];
  messages.splice(start, 0, wakeRow(reason));

  return { ...settled, messages };
}
