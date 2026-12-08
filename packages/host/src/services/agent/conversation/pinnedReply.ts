/**
 * A reply that was streaming when the user sent a message keeps its place
 * above that message: its text so far goes into the transcript, and the rest
 * of its API message lands there rather than below the user's bubble.
 */

import type {
  AgentConversation,
  LlmStreamEvent,
} from "@argus/conversation/types";
import { pinDraft } from "./drafts";

interface Pin {
  /** The API message whose later blocks follow `afterId`. */
  messageId: string;
  afterId: string;
  /** The placeholder still streaming, until its message lands on it. */
  streamingId?: string;
}

const pins = new Map<string, Pin>();

type Change = (fn: (c: AgentConversation) => AgentConversation) => void;

/** Before a user message folds: lock the reply streaming now in above it. */
export function pinStreamingReply(agentId: string, change: Change): boolean {
  const draft = pinDraft(agentId);
  if (!draft) {
    return false;
  }
  const id = crypto.randomUUID();
  change((c) => ({
    ...c,
    messages: [
      ...c.messages,
      {
        id,
        role: "assistant",
        textBlocks: [draft.text],
        toolCalls: [],
        timestamp: Date.now(),
      },
    ],
  }));
  pins.set(agentId, {
    messageId: draft.messageId,
    afterId: id,
    streamingId: id,
  });

  return true;
}

/** The pinned placeholder's text as it keeps streaming. */
export function withPinnedText(
  agentId: string,
  conv: AgentConversation,
  text: string,
): AgentConversation {
  const id = pins.get(agentId)?.streamingId;
  if (!id) {
    return conv;
  }

  return {
    ...conv,
    messages: conv.messages.map((m) =>
      m.id === id ? { ...m, textBlocks: [text] } : m,
    ),
  };
}

/** Move what `event` just appended back to the pinned reply's place. */
export function placePinnedReply(
  agentId: string,
  before: AgentConversation,
  after: AgentConversation,
  event: LlmStreamEvent,
): AgentConversation {
  const pin = pins.get(agentId);
  if (
    !pin ||
    event.type !== "assistant" ||
    event.parent_tool_use_id ||
    after.messages.length !== before.messages.length + 1
  ) {
    return after;
  }
  const landed = after.messages[after.messages.length - 1]!;
  const rest = after.messages.slice(0, -1);
  const streamingId = pin.streamingId;
  if (streamingId && landed.textBlocks.some((t) => t.trim())) {
    pin.streamingId = undefined;

    return {
      ...after,
      messages: rest.map((m) =>
        m.id === streamingId ? { ...landed, id: streamingId } : m,
      ),
    };
  }
  const at = rest.findIndex((m) => m.id === pin.afterId);
  if (event.message.id !== pin.messageId || at < 0) {
    pins.delete(agentId);

    return after;
  }
  pin.afterId = landed.id;

  return {
    ...after,
    messages: [...rest.slice(0, at + 1), landed, ...rest.slice(at + 1)],
  };
}

export function unpinReply(agentId: string): void {
  pins.delete(agentId);
}
