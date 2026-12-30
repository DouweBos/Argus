/**
 * The chat for people who don't read code: each turn's work as one friendly
 * line, the agent's last screenshot inline, and decisions in plain words.
 */

import { type ReactNode, useMemo } from "react";
import {
  simpleTranscriptItems,
  type TimelineMark,
  timelineItemOf,
  transcriptTimeline,
} from "@argus/client-core";
import { Button, CalloutCard, WorkSteps } from "@argus/peacock";
import type { RemoteMessage, RemoteToolCall } from "../../lib/protocol";
import { usePromptsStore } from "../../stores/prompts";
import { ChatImage } from "./ChatImage";
import { type DayRow, DayRows, type TimelineItemOf } from "./DayRows";
import { isCallPending } from "./pendingCalls";
import { pendingActions } from "./TranscriptMessage";
import styles from "./SimpleTranscriptRows.module.css";

function Decision({
  agentId,
  call,
  action,
}: {
  agentId: string;
  call: RemoteToolCall;
  action: string;
}) {
  const respond = usePromptsStore((s) => s.respond);
  // Questions, plans and secrets already ask in their own words.
  const { pendingForm } = pendingActions(agentId, call, respond);
  if (pendingForm) {
    return <div className={styles.inset}>{pendingForm}</div>;
  }

  return (
    <div className={styles.inset}>
      <CalloutCard
        tone="accent"
        title={`Can I go ahead and ${action}?`}
        actions={
          <>
            <Button
              variant="primary"
              size="sm"
              onClick={() => void respond(agentId, call.id, "allow")}
            >
              Go ahead
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void respond(agentId, call.id, "deny")}
            >
              Not now
            </Button>
          </>
        }
      />
    </div>
  );
}

export function SimpleTranscriptRows({
  agentId,
  messages,
  agentRunning,
  renderMessage,
  timelineItem = timelineItemOf,
}: {
  agentId: string;
  messages: RemoteMessage[];
  agentRunning: boolean;
  renderMessage: (msg: RemoteMessage, mark?: TimelineMark) => ReactNode;
  timelineItem?: TimelineItemOf;
}) {
  const prompts = usePromptsStore((s) => s.prompts);
  const answered = usePromptsStore((s) => s.answered);
  const items = useMemo(
    () =>
      // Top-level calls only: a sub-agent's decision is answered at the transcript's foot.
      simpleTranscriptItems(messages, agentRunning, (call) =>
        isCallPending(agentId, call, true, { prompts, answered }),
      ),
    [messages, agentRunning, agentId, prompts, answered],
  );

  // Steps, screenshots and decisions are activity: they never start a day or a run.
  const { marks } = useMemo(
    () =>
      transcriptTimeline(
        items.map((item) =>
          item.kind === "message"
            ? timelineItem(item.message)
            : { kind: "activity", id: item.id },
        ),
      ),
    [items, timelineItem],
  );

  const rows = items.map((item): DayRow => {
    switch (item.kind) {
      case "message": {
        const mark = marks.get(item.message.id);

        return { key: item.id, day: mark?.day, node: renderMessage(item.message, mark) };
      }
      case "steps":
        return {
          key: item.id,
          node: <WorkSteps labels={item.labels} working={item.working} />,
        };
      case "image":
        return {
          key: item.id,
          node: (
            <div className={styles.inset}>
              <ChatImage
                alt="Your app"
                className={styles.screenshot}
                imageRef={item.image}
                scope={{ agentId }}
              />
            </div>
          ),
        };
      case "decision":
        return {
          key: item.id,
          node: <Decision action={item.action} agentId={agentId} call={item.call} />,
        };
    }
  });

  return <DayRows rows={rows} />;
}
