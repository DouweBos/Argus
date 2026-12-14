/**
 * The reply an agent is still writing, drawn as the assistant message it will
 * become. Subscribes on its own, so a batch re-renders this row alone.
 */

import { useLayoutEffect, useState } from "react";
import {
  dayLabel,
  stepTimeline,
  type TimelineEnd,
  timelineStart,
} from "@argus/client-core";
import { DayDivider, Markdown, MessageBubble, MessageHeader } from "@argus/peacock";
import { useDraftsStore } from "../../stores/drafts";
import { useMidnight } from "./useMidnight";

// No mermaid: a half-written diagram fails to parse on every batch.
const renderDraftMarkdown = (text: string) => <Markdown text={text} />;

export function DraftReply({
  agentId,
  agentName,
  namesSenders = false,
  timeline,
  onGrow,
}: {
  agentId: string;
  agentName: string;
  /** Name the agent in the header: someone besides you and it has written. */
  namesSenders?: boolean;
  /** Where the transcript's days and runs ended; the reply continues from there. */
  timeline?: TimelineEnd;
  /** The row changed height; keeps the transcript pinned to the bottom. */
  onGrow: () => void;
}) {
  const draft = useDraftsStore((s) => s.draftByAgent[agentId]);
  const text = draft?.kind === "text" ? draft.text.trim() : "";
  const draftId = text ? draft?.id : undefined;
  // The host sends no start time, so the reply started when its first words arrived.
  const [start, setStart] = useState<{ id: string; at: number } | null>(null);
  useLayoutEffect(() => {
    if (draftId !== undefined && start?.id !== draftId) {
      setStart({ id: draftId, at: Date.now() });
    }
  }, [draftId, start]);
  useLayoutEffect(() => onGrow(), [text, onGrow]);
  const now = useMidnight();

  if (!text || !start || start.id !== draftId) {
    return null;
  }
  const mark = stepTimeline(
    { ...(timeline ?? timelineStart()) },
    { kind: "message", id: "draft", sender: "agent", timestamp: start.at },
  );

  return (
    <>
      {mark?.day && <DayDivider label={dayLabel(mark.day, now)} />}
      <MessageBubble
        role="assistant"
        timestamp={start.at}
        header={
          mark?.header ? <MessageHeader
              sender={namesSenders ? agentName : undefined}
              timestamp={start.at}
            /> : undefined
        }
        continuation={!mark?.header}
        textBlocks={[text]}
        renderMarkdown={renderDraftMarkdown}
      />
    </>
  );
}
