/**
 * Following the block an agent is still writing with the host's
 * `agent.draft` batches. Pure; the store keeps one draft per agent.
 */

import type {
  GatewayEventPayload,
  RemoteMessage,
} from "@argus/remote-protocol";

/** `agent.draft`: text to apply at `offset` of the draft held under `id`, or null. */
export type RemoteAgentDraftEvent = GatewayEventPayload<"agent.draft">;

export interface HeldDraft {
  id: string;
  kind: "text" | "thinking";
  text: string;
}

/** The draft after one batch; null once cleared or after a gap. */
export function applyDraft(
  held: HeldDraft | null | undefined,
  payload: RemoteAgentDraftEvent,
): HeldDraft | null {
  const next = payload.draft;
  if (!next) {
    return null;
  }
  if (next.offset === 0) {
    return { id: next.id, kind: next.kind, text: next.text };
  }
  // A batch that doesn't follow what's held waits for the next block.
  if (!held || held.id !== next.id || next.offset > held.text.length) {
    return null;
  }

  return {
    id: next.id,
    kind: next.kind,
    text: held.text.slice(0, next.offset) + next.text,
  };
}

/** A transcript delta already carries this text draft's finished message. */
export function draftSettledBy(
  draft: HeldDraft,
  messages: RemoteMessage[],
): boolean {
  const text = draft.text.trim();
  if (draft.kind !== "text" || text === "") {
    return false;
  }

  return messages.some(
    (m) => m.role === "assistant" && m.text_blocks.join("\n").includes(text),
  );
}
