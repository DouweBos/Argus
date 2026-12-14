/**
 * A chat's rows with each turn's work folded into a "Worked for…" line, as
 * the phone and the Mac draw it. A decision waiting inside a turn keeps its
 * work open.
 */

import { Fragment, type ReactNode, useEffect, useMemo, useState } from "react";
import {
  awaitsDecision,
  type TimelineMark,
  timelineItemOf,
  transcriptItems,
  transcriptTimeline,
  type WorkLog,
  workLogCallCount,
  workLogIsWorking,
  workLogLabel,
} from "@argus/client-core";
import { WorkLogRow } from "@argus/peacock";
import type { RemoteMessage } from "../../lib/protocol";
import { usePromptsStore } from "../../stores/prompts";
import { capture } from "../../telemetry/telemetry";
import { type DayRow, DayRows, type TimelineItemOf } from "./DayRows";

/** The time, once a second while `active`. */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) {
      return;
    }
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);

    return () => clearInterval(id);
  }, [active]);

  return now;
}

function WorkLogItem({
  agentId,
  log,
  agentRunning,
  children,
}: {
  agentId: string;
  log: WorkLog;
  agentRunning: boolean;
  children: ReactNode;
}) {
  const prompts = usePromptsStore((s) => s.prompts);
  const answered = usePromptsStore((s) => s.answered);
  const [expanded, setExpanded] = useState(false);
  const working = workLogIsWorking(log, agentRunning);
  const now = useNow(working);
  const waiting = log.messages.some((m) =>
    m.tool_calls.some((tc) => {
      const key = `${agentId}:${tc.id}`;

      return !answered[key] && (awaitsDecision(tc) || prompts[key] != null);
    }),
  );

  return (
    <WorkLogRow
      detail={workLogCallCount(log)}
      label={workLogLabel(log, working, now)}
      locked={waiting}
      open={expanded || waiting}
      working={working}
      onToggle={() => {
        if (!expanded) {
          capture("web_transcript_work_log_opened", { working });
        }
        setExpanded((e) => !e);
      }}
    >
      {children}
    </WorkLogRow>
  );
}

export function TranscriptRows({
  agentId,
  messages,
  agentRunning,
  renderMessage,
  timelineItem = timelineItemOf,
}: {
  agentId: string;
  messages: RemoteMessage[];
  /** The agent is mid-turn: the newest work counts up. */
  agentRunning: boolean;
  /** `mark` is the message's place in the day and run; work inside a log has none. */
  renderMessage: (msg: RemoteMessage, mark?: TimelineMark) => ReactNode;
  timelineItem?: TimelineItemOf;
}) {
  const items = useMemo(() => transcriptItems(messages), [messages]);
  // Folded work is activity: it never starts a day or a run.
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
      case "run":
        return {
          key: item.id,
          node: item.messages.map((m) => <Fragment key={m.id}>{renderMessage(m)}</Fragment>),
        };
      case "work":
        return {
          key: item.id,
          node: (
              <WorkLogItem
                agentId={agentId}
                agentRunning={agentRunning}
                log={item.log}
              >
                {item.log.messages.map((m) => (
                  <Fragment key={m.id}>{renderMessage(m)}</Fragment>
                ))}
              </WorkLogItem>
          ),
        };
    }
  });

  return <DayRows rows={rows} />;
}
