/** Replying to an earlier message: what the transcript keeps, and what the agent reads. */

import type {
  AgentConversation,
  ConversationQuote,
} from "@argus/conversation/types";

/** Enough to say which part is meant; the agent has the rest in its context. */
export const MAX_QUOTE_CHARS = 4_000;

export interface QuoteRequest {
  messageId: string;
  text: string;
}

function clip(text: string): string {
  const t = text.trim();

  return t.length <= MAX_QUOTE_CHARS
    ? t
    : `${t.slice(0, MAX_QUOTE_CHARS - 1).trimEnd()}…`;
}

/** The quote as the transcript keeps it, with the role of the message it names. */
export function resolveQuote(
  conversation: AgentConversation,
  request: QuoteRequest,
): ConversationQuote {
  const quoted = conversation.messages.find((m) => m.id === request.messageId);
  if (!quoted) {
    throw "The message you replied to is no longer in this chat.";
  }
  const text = clip(request.text);
  if (!text) {
    throw "There's nothing to quote.";
  }

  return { messageId: quoted.id, role: quoted.role, text };
}

/** The prompt the agent gets: the quote, marked as one, then the reply. */
export function withQuote(quote: ConversationQuote, text: string): string {
  const whose = {
    assistant: "your earlier message",
    user: "my earlier message",
    system: "this earlier note",
  }[quote.role];
  const block = quote.text
    .split("\n")
    .map((line) => (line ? `> ${line}` : ">"))
    .join("\n");

  return `Replying to ${whose}:\n\n${block}\n\n${text}`;
}
