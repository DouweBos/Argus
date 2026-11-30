/**
 * The reply an agent is still writing, drawn as the assistant message it will
 * become. Subscribes on its own, so a batch re-renders this row alone.
 */

import { useLayoutEffect } from "react";
import { Markdown, MessageBubble } from "@argus/peacock";
import { useDraftsStore } from "../../stores/drafts";

// No mermaid: a half-written diagram fails to parse on every batch.
const renderDraftMarkdown = (text: string) => <Markdown text={text} />;

export function DraftReply({
  agentId,
  onGrow,
}: {
  agentId: string;
  /** The row changed height; keeps the transcript pinned to the bottom. */
  onGrow: () => void;
}) {
  const text = useDraftsStore((s) => {
    const draft = s.draftByAgent[agentId];

    return draft?.kind === "text" ? draft.text.trim() : "";
  });
  useLayoutEffect(() => onGrow(), [text, onGrow]);

  if (!text) {
    return null;
  }

  return (
    <MessageBubble
      role="assistant"
      textBlocks={[text]}
      renderMarkdown={renderDraftMarkdown}
    />
  );
}
