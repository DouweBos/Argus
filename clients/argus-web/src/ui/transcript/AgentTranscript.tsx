/**
 * A live agent's chat: turns folded into "Worked for…" lines, decisions drawn
 * inline, the message menu, the computer-side queue, and the limit banners.
 */

import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type TimelineMark,
  hasThirdParty,
  timelineItemOf,
  transcriptTimeline,
} from "@argus/client-core";
import {
  EmptyState,
  Icons,
  LimitResumeBanner,
  QueuedMessageList,
  Spinner,
  TaskList,
  TodoList,
} from "@argus/peacock";
import type { RemoteMessage } from "../../lib/protocol";
import { useAgentsStore } from "../../stores/agents";
import { useConnectionStore } from "../../stores/connection";
import { imageKey, useTranscriptsStore } from "../../stores/transcripts";
import { WorkingIndicator } from "../WorkingIndicator";
import { collectImageIds } from "./toolCallData";
import { DraftReply } from "./DraftReply";
import { interleaveByTime } from "./interleave";
import { LimitHandoff } from "./LimitHandoff";
import { QueuedRow } from "./QueuedRow";
import { SimpleTranscriptRows } from "./SimpleTranscriptRows";
import { SubagentPrompts } from "./SubagentPrompts";
import { TranscriptMessage } from "./TranscriptMessage";
import { TranscriptRows } from "./TranscriptRows";
import { useMessageMenu } from "./useMessageMenu";
import { useRunnerName } from "./useRunnerName";
import { useTranscriptScroll } from "./useTranscriptScroll";

/** Follow the agent while it is on screen, with a gentle poll behind the events. */
function useFollowAgent(agentId: string): void {
  const connection = useConnectionStore((s) => s.connection);
  const loadTranscript = useTranscriptsStore((s) => s.loadTranscript);
  const loadQueue = useAgentsStore((s) => s.loadQueue);
  const watchAgent = useAgentsStore((s) => s.watchAgent);
  const loadAgentStatus = useAgentsStore((s) => s.loadAgentStatus);

  useEffect(() => {
    if (connection !== "ready") {
      return;
    }
    // Status rides along: a missed `agent.status` otherwise leaves the composer on "send" all turn.
    const refresh = () => {
      loadTranscript(agentId).catch(() => {});
      loadAgentStatus(agentId).catch(() => {});
    };
    loadQueue(agentId).catch(() => {});
    refresh();
    watchAgent(agentId, true);
    // Events before the subscription lands are never delivered; a quick refetch closes that race.
    const raceCatch = setTimeout(refresh, 600);
    const poll = setInterval(refresh, 5000);
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        refresh();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);

    return () => {
      watchAgent(agentId, false);
      clearTimeout(raceCatch);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [connection, agentId, loadQueue, loadTranscript, loadAgentStatus, watchAgent]);
}

/** Client-only messages slotted into the chat by time, each drawn by `render` rather than as a message. */
export interface TranscriptInterleave {
  messages: RemoteMessage[];
  render: (msg: RemoteMessage) => ReactNode;
}

export function AgentTranscript({
  agentId,
  messageMenu = true,
  simple = false,
  empty,
  interleave,
  agentName,
}: {
  agentId: string;
  /** What headers call the agent: the teammate's name, "Assistant"; its runner's name when absent. */
  agentName?: string;
  interleave?: TranscriptInterleave;
  /** What an agent with no messages yet shows in place of the generic empty state. */
  empty?: ReactNode;
  /** Copy / edit / fork; a huddle guest goes without. */
  messageMenu?: boolean;
  /** For people who don't read code: each turn's work as one friendly line, no tool calls, tasks or timings. */
  simple?: boolean;
}) {
  const serverMessages = useTranscriptsStore((s) => s.messagesByAgent[agentId]);
  const optimistic = useTranscriptsStore((s) => s.optimisticByAgent[agentId]);
  const tasks = useTranscriptsStore((s) => s.tasksByAgent[agentId]);
  const todos = useTranscriptsStore((s) => s.todosByAgent[agentId]);
  const imageCache = useTranscriptsStore((s) => s.imageCache);
  const loadOlderMessages = useTranscriptsStore((s) => s.loadOlderMessages);
  const loadImage = useTranscriptsStore((s) => s.loadImage);
  const olderUnloaded = useTranscriptsStore((s) => s.prevBeforeByAgent[agentId] != null);
  const queued = useAgentsStore((s) => s.queuedByAgent[agentId]);
  const status = useAgentsStore((s) => s.statusByAgent[agentId]);
  const hasControl = useConnectionStore((s) => s.hasControl());
  const dismissLimitResume = useAgentsStore((s) => s.dismissLimitResume);
  const endRef = useRef<HTMLDivElement>(null);
  const [editingQueuedId, setEditingQueuedId] = useState<string | null>(null);
  const { menu, editFor, dialog } = useMessageMenu(agentId, messageMenu);
  const runnerName = useRunnerName(status?.runner_id);
  const sender = agentName ?? runnerName;
  useFollowAgent(agentId);

  // The snapshot plus not-yet-confirmed sends, so a message shows the moment it's sent.
  const extra = interleave?.messages;
  const messages = useMemo(() => {
    if (serverMessages === undefined) {
      return undefined;
    }
    const own = [...serverMessages, ...(optimistic ?? [])];

    return extra?.length ? interleaveByTime(own, extra, !olderUnloaded) : own;
  }, [serverMessages, optimistic, extra, olderUnloaded]);
  const extraIds = useMemo(() => new Set(extra?.map((m) => m.id)), [extra]);
  const namesSenders = useMemo(
    () => (messages ? hasThirdParty(messages) : false),
    [messages],
  );
  // Slotted-in threads and posts draw their own author and time: dividers to the timeline.
  const timelineItem = useCallback(
    (msg: RemoteMessage) =>
      extraIds.has(msg.id)
        ? { kind: "marker" as const, id: msg.id, timestamp: msg.timestamp }
        : timelineItemOf(msg),
    [extraIds],
  );
  // Where the reply being written picks up; folded narration counting as a message here is close enough.
  const timelineEnd = useMemo(
    () => (messages ? transcriptTimeline(messages.map(timelineItem)).end : undefined),
    [messages, timelineItem],
  );
  const { isAtBottom, loadingOlder, scrollToBottom, pinToBottom } =
    useTranscriptScroll({
    endRef,
    content: messages,
    mounted: messages !== undefined,
    canLoadOlder: () =>
      useTranscriptsStore.getState().prevBeforeByAgent[agentId] != null,
    loadOlder: () => loadOlderMessages(agentId),
  });

  const imageIds = useMemo(
    () => (messages ? collectImageIds(messages) : []),
    [messages],
  );
  useEffect(() => {
    for (const id of imageIds) {
      loadImage(agentId, id).catch(() => {});
    }
  }, [agentId, imageIds, loadImage]);

  const imageSrc = useCallback(
    (imageId: string) => imageCache[imageKey(agentId, imageId)],
    [agentId, imageCache],
  );
  const renderMessage = (msg: RemoteMessage, mark?: TimelineMark) =>
    interleave && extraIds.has(msg.id) ? (
      interleave.render(msg)
    ) : (
    <TranscriptMessage
      agentId={agentId}
      agentName={sender}
      edit={editFor(msg)}
      header={mark?.header}
      imageSrc={imageSrc}
      live
      namesSenders={namesSenders}
      menu={menu}
      msg={msg}
    />
  );

  if (messages === undefined) {
    return (
      <div className="aw-center">
        <Spinner />
        <span className="aw-muted">Loading transcript</span>
      </div>
    );
  }
  if (messages.length === 0) {
    return (
      <div className="aw-transcript-list">
        {empty ?? (
          <EmptyState
            icon={<Icons.AgentIcon size={22} />}
            title="No messages yet"
            body="This agent hasn't produced any output yet. New messages stream in live."
          />
        )}
        <DraftReply agentId={agentId} agentName={sender} onGrow={pinToBottom} />
        {!simple && <WorkingIndicator agentId={agentId} onGrow={pinToBottom} />}
        <div ref={endRef} />
      </div>
    );
  }

  const limitResumeAt = status?.limit_resume_at ?? null;

  return (
    <div className="aw-transcript-list">
      {loadingOlder && (
        <div className="aw-load-older">
          <Spinner size="sm" />
          <span className="aw-muted">Loading earlier messages</span>
        </div>
      )}
      {!simple && tasks && tasks.length > 0 && <TaskList tasks={tasks} />}
      {!simple && todos && todos.length > 0 && <TodoList todos={todos} />}
      {simple ? (
        <SimpleTranscriptRows
          agentId={agentId}
          agentRunning={status?.status === "running"}
          imageSrc={imageSrc}
          messages={messages}
          renderMessage={renderMessage}
          timelineItem={timelineItem}
        />
      ) : (
        <TranscriptRows
          agentId={agentId}
          agentRunning={status?.status === "running"}
          messages={messages}
          renderMessage={renderMessage}
          timelineItem={timelineItem}
        />
      )}
      <SubagentPrompts agentId={agentId} imageSrc={imageSrc} messages={messages} />
      <DraftReply
        agentId={agentId}
        agentName={sender}
        namesSenders={namesSenders}
        timeline={timelineEnd}
        onGrow={pinToBottom}
      />
      {!simple && <WorkingIndicator agentId={agentId} onGrow={pinToBottom} />}
      {limitResumeAt !== null && (
        <LimitResumeBanner
          resumeAt={limitResumeAt}
          onCancel={
            hasControl
              ? () => {
                  dismissLimitResume(agentId).catch(() => {});
                }
              : undefined
          }
        />
      )}
      {status?.limit_stalled && <LimitHandoff agentId={agentId} />}
      {queued && queued.length > 0 && (
        <QueuedMessageList>
          {queued.map((q) => (
            <QueuedRow
              key={q.id}
              agentId={agentId}
              editing={editingQueuedId === q.id}
              message={q}
              onStartEdit={() => setEditingQueuedId(q.id)}
              onStopEdit={() => setEditingQueuedId(null)}
            />
          ))}
        </QueuedMessageList>
      )}
      <div ref={endRef} />
      {!isAtBottom && (
        <button
          aria-label="Scroll to bottom"
          className="aw-scroll-bottom"
          onClick={scrollToBottom}
        >
          <Icons.ChevronDownIcon size={12} />
          Scroll to bottom
        </button>
      )}
      {dialog}
    </div>
  );
}
