/**
 * The message the composer's next send replies to: set by a message's Reply,
 * shown as a chip over the input, sent as `quote` and cleared. One at a time;
 * another agent's composer doesn't show it.
 */

import { create } from "zustand";
import type { RemoteMessageQuote } from "../lib/protocol";

export interface PendingQuote extends RemoteMessageQuote {
  agentId: string;
}

interface ComposerQuoteState {
  quote: PendingQuote | null;
  reply: (agentId: string, quote: RemoteMessageQuote) => void;
  /** Drops it; with an agent, only that agent's. */
  clear: (agentId?: string) => void;
}

export const useComposerQuoteStore = create<ComposerQuoteState>()((set) => ({
  quote: null,
  reply: (agentId, quote) => set({ quote: { ...quote, agentId } }),
  clear: (agentId) =>
    set((s) =>
      agentId === undefined || s.quote?.agentId === agentId
        ? { quote: null }
        : {},
    ),
}));

/** `quote` as `agents.send` / `agents.queue_add` take it. */
export function wireQuote(
  quote: RemoteMessageQuote | undefined,
): { quote: { message_id: string; text: string } } | Record<string, never> {
  return quote ? { quote: { message_id: quote.message_id, text: quote.text } } : {};
}

export function resetComposerQuote(): void {
  useComposerQuoteStore.setState({ quote: null });
}
