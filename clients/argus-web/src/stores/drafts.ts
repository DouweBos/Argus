/**
 * The block each agent is still writing, from the host's `agent.draft`
 * batches. Its own store, so a batch re-renders the draft row and never the
 * transcript.
 */

import { create } from "zustand";
import {
  applyDraft,
  draftSettledBy,
  type HeldDraft,
  type RemoteAgentDraftEvent,
} from "@argus/client-core";
import type { RemoteMessage } from "../lib/protocol";

interface DraftsState {
  draftByAgent: Record<string, HeldDraft>;
}

export const useDraftsStore = create<DraftsState>()(() => ({
  draftByAgent: {},
}));

function setDraft(agentId: string, draft: HeldDraft | null): void {
  useDraftsStore.setState((s) => {
    if (draft === null) {
      if (!(agentId in s.draftByAgent)) {
        return s;
      }
      const rest = { ...s.draftByAgent };
      delete rest[agentId];

      return { draftByAgent: rest };
    }

    return { draftByAgent: { ...s.draftByAgent, [agentId]: draft } };
  });
}

/** `agent.draft`: one batch applied to what's held. */
export function receiveDraft(event: RemoteAgentDraftEvent): void {
  const held = useDraftsStore.getState().draftByAgent[event.agent_id];
  setDraft(event.agent_id, applyDraft(held, event));
}

export function clearDraft(agentId: string): void {
  setDraft(agentId, null);
}

/** A transcript delta carrying the finished reply retires its draft before the host's null does. */
export function settleDraft(agentId: string, messages: RemoteMessage[]): void {
  const held = useDraftsStore.getState().draftByAgent[agentId];
  if (held && draftSettledBy(held, messages)) {
    clearDraft(agentId);
  }
}

export function resetDrafts(): void {
  useDraftsStore.setState({ draftByAgent: {} });
}
