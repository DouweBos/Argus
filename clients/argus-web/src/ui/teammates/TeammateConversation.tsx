/**
 * A teammate's one chat, like a DM. A Slack, Linear, handoff or earlier
 * conversation the route names opens beside it, the way a chat app shows a
 * thread; the rest sit behind the Threads button.
 */

import type { TeammateThread } from "@argus/remote-protocol";
import { useRef, useState, type ReactNode } from "react";
import { formatRelative } from "@argus/client-core";
import {
  Banner,
  Button,
  EmptyState,
  Icons,
  PickerPopover,
  Spinner,
  TeammateEarlierChatBar,
  TeammatePageBar,
  TeammateThreadList,
  TeammateThreadPanel,
} from "@argus/peacock";
import type { Screen } from "../../routing/screens";
import { useTeammatesStore } from "../../stores/teammates";
import styles from "./TeammateConversation.module.css";
import { TeammateChatPane } from "./TeammateChatPane";
import { showTeammatePage } from "./teammateNav";
import { threadLastActiveAt } from "./teammateRowText";
import { showTeammateThread, useTeammateChats, type TeammateChat } from "./useTeammateChats";

/** The session of the teammate's main chat on screen, which the host holds message alerts back for. */
export function useTeammateChatSession(screen: Screen): string | null {
  return useTeammatesStore((s) => {
    if (screen.name !== "teammate" || screen.page !== "chat") {
      return null;
    }
    const id = s.mainOpenedById[screen.teammateId];

    return (id && s.openedByThread[id]?.session_id) || null;
  });
}

function threadItems(threads: TeammateThread[]) {
  return threads.map((t) => ({
    id: t.id,
    title: t.title,
    surface: t.surface,
    lastMessageLabel: formatRelative(threadLastActiveAt(t)),
    failed: Boolean(t.failure),
  }));
}

export function TeammateConversation({
  teammateId,
  threadId,
}: {
  teammateId: string;
  threadId: string | null;
}) {
  const chats = useTeammateChats(teammateId, threadId);
  const error = useTeammatesStore((s) => s.error);
  const [listOpen, setListOpen] = useState(false);
  const listTrigger = useRef<HTMLSpanElement>(null);
  const count = chats.sideThreads.length;
  const show = (id: string | null) => showTeammateThread(teammateId, id);

  return (
    <>
      <TeammatePageBar
        actions={
          <>
            <span ref={listTrigger}>
              <Button
                leading={<Icons.ChatIcon size={12} />}
                size="sm"
                title="Conversations from Slack, Linear and other teammates, and earlier chats"
                variant="secondary"
                onClick={() => setListOpen((o) => !o)}
              >
                {count ? `Threads (${count})` : "Threads"}
              </Button>
            </span>
            {chats.hasControl && (
              <Button
                disabled={chats.creating}
                leading={<Icons.ComposeIcon size={12} />}
                size="sm"
                title="Start a fresh chat. It keeps its memory."
                onClick={() => void chats.startFresh()}
              >
                Start Fresh
              </Button>
            )}
          </>
        }
        page="chat"
        onPage={(page) => showTeammatePage(teammateId, page)}
      />
      {listOpen && (
        <PickerPopover
          placement="below"
          triggerRef={listTrigger}
          width={300}
          onClose={() => setListOpen(false)}
        >
          <TeammateThreadList
            selectedId={chats.sideId}
            threads={threadItems(chats.sideThreads)}
            onArchive={chats.hasControl ? (id) => void chats.archive(id) : undefined}
            onOpen={(id) => {
              setListOpen(false);
              show(id);
            }}
          />
        </PickerPopover>
      )}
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
                loaded={chats.loaded}
                teammateId={teammateId}
              />
            </TeammateThreadPanel>
          </div>
        )}
      </div>
    </>
  );
}

function ChatOrState({
  chat,
  failed,
  hasControl,
  loaded,
  onRetry,
  teammateId,
}: {
  teammateId: string;
  chat: TeammateChat | null;
  failed: string | null;
  hasControl: boolean;
  loaded: boolean;
  onRetry?: () => void;
}): ReactNode {
  if (chat) {
    return (
      <TeammateChatPane
        agentId={chat.agentId}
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
