/**
 * A teammate's one conversation, like a DM. Each Slack, Linear and handoff
 * thread shows in it as the message that started it; the thread the route
 * names opens beside it, the way a chat app shows a thread.
 */

import { Fragment, type ReactNode } from "react";
import {
  Banner,
  Button,
  EmptyState,
  Icons,
  Spinner,
  TeammateEarlierChatBar,
  TeammatePageBar,
  TeammateThreadPanel,
} from "@argus/peacock";
import type { TranscriptInterleave } from "../transcript/AgentTranscript";
import type { Screen } from "../../routing/screens";
import { useScrollToMessage } from "../transcript/scrollToMessage";
import { useTeammatesStore } from "../../stores/teammates";
import styles from "./TeammateConversation.module.css";
import { TeammateChatPane } from "./TeammateChatPane";
import { showTeammatePage } from "./teammateNav";
import { showTeammateThread, useTeammateChats, type TeammateChat } from "./useTeammateChats";
import { useSlackPosts } from "./useSlackPosts";
import { useThreadAnchors } from "./useThreadAnchors";

/**
 * The session on screen: an open thread, which viewing marks read, else the
 * main chat, whose message alerts the host holds back while it shows.
 */
export function useTeammateChatSession(screen: Screen): string | null {
  return useTeammatesStore((s) => {
    if (screen.name !== "teammate" || screen.page !== "chat") {
      return null;
    }
    const thread = screen.threadId && s.openedByThread[screen.threadId];
    if (thread) {
      return thread.session_id;
    }
    const id = s.mainOpenedById[screen.teammateId];

    return (id && s.openedByThread[id]?.session_id) || null;
  });
}

export function TeammateConversation({
  messageId,
  teammateId,
  threadId,
}: {
  teammateId: string;
  threadId: string | null;
  /** `?message=`: the thread's message to scroll to once it has loaded. */
  messageId?: string | null;
}) {
  const chats = useTeammateChats(teammateId, threadId);
  useScrollToMessage(messageId);
  const error = useTeammatesStore((s) => s.error);
  const anchors = useThreadAnchors(teammateId, chats.sideId);
  const slackPosts = useSlackPosts(teammateId, chats.sideThread);
  const show = (id: string | null) => showTeammateThread(teammateId, id);

  return (
    <>
      <TeammatePageBar
        actions={
          chats.hasControl && (
            <Button
              disabled={chats.creating}
              leading={<Icons.ComposeIcon size={12} />}
              size="sm"
              title="Start a fresh chat. It keeps its memory."
              onClick={() => void chats.startFresh()}
            >
              Start Fresh
            </Button>
          )
        }
        page="chat"
        onPage={(page) => showTeammatePage(teammateId, page)}
      />
      {error && (
        <Banner tone="error" onDismiss={useTeammatesStore.getState().clearError}>
          {error}
        </Banner>
      )}
      <div className={[styles.layout, chats.sideId ? styles.withSide : ""].join(" ")}>
        <section aria-label="Chat" className={styles.column}>
          {chats.main && chats.earlier && (
            <TeammateEarlierChatBar onShow={() => show(chats.earlier?.id ?? null)} />
          )}
          <ChatOrState
            chat={chats.main}
            failed={chats.failed}
            hasControl={chats.hasControl}
            interleave={anchors}
            loaded={chats.loaded}
            teammateId={teammateId}
            onRetry={chats.retry}
          />
        </section>
        {chats.sideId && (
          <div className={styles.side}>
            <TeammateThreadPanel
              surface={chats.sideThread?.surface ?? null}
              title={chats.sideThread?.title ?? ""}
              onArchive={
                chats.hasControl ? () => void chats.archive(chats.sideId ?? "") : undefined
              }
              onClose={() => show(null)}
            >
              <ChatOrState
                chat={chats.side}
                failed={chats.sideFailed}
                hasControl={chats.hasControl}
                interleave={slackPosts.interleave}
                loaded={chats.loaded}
                teammateId={teammateId}
              />
            </TeammateThreadPanel>
          </div>
        )}
      </div>
      {slackPosts.dialog}
    </>
  );
}

function ChatOrState({
  chat,
  failed,
  hasControl,
  interleave,
  loaded,
  onRetry,
  teammateId,
}: {
  teammateId: string;
  chat: TeammateChat | null;
  failed: string | null;
  hasControl: boolean;
  interleave?: TranscriptInterleave;
  loaded: boolean;
  onRetry?: () => void;
}): ReactNode {
  if (chat) {
    return (
      <TeammateChatPane
        agentId={chat.agentId}
        interleave={interleave}
        key={chat.agentId}
        teammateId={teammateId}
        threadId={chat.threadId}
      />
    );
  }
  if (failed) {
    return (
      <EmptyState
        action={
          onRetry && (
            <Button size="sm" onClick={onRetry}>
              Try again
            </Button>
          )
        }
        body={failed}
        icon={<Icons.ChatIcon size={18} />}
        title="Couldn't open the conversation"
      />
    );
  }
  // No main chat to read without control, but its threads still show.
  if (!hasControl && loaded && interleave) {
    return (
      <div className="aw-main">
        <div className="aw-transcript-list">
          {interleave.messages.map((m) => (
            <Fragment key={m.id}>{interleave.render(m)}</Fragment>
          ))}
        </div>
      </div>
    );
  }
  if (!hasControl && loaded) {
    return (
      <EmptyState
        body="Talking to a teammate needs the control grant on this device."
        icon={<Icons.ChatIcon size={18} />}
        title="No conversations yet"
      />
    );
  }

  return (
    <div className="aw-center">
      <Spinner />
    </div>
  );
}
