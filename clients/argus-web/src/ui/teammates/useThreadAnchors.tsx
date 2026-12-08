/**
 * The teammate's Slack, Linear and handoff threads as anchored messages for
 * its conversation. Opening one is a route change, so back and links work.
 */

import { useEffect, useMemo } from "react";
import { useConnectionStore } from "../../stores/connection";
import { useTeammatesStore } from "../../stores/teammates";
import { capture } from "../../telemetry/telemetry";
import type { TranscriptInterleave } from "../transcript/AgentTranscript";
import { ThreadAnchorMessage } from "./ThreadAnchorMessage";
import { anchoredThreads, anchorMessage, anchorThreadId } from "./threadAnchors";
import { showTeammateThread } from "./useTeammateChats";

// Nothing pushes a side thread's new messages to this client; a slow poll keeps the counts current.
const THREADS_POLL_MS = 15_000;

export function useThreadAnchors(
  teammateId: string,
  openThreadId: string | null,
): TranscriptInterleave | undefined {
  const ready = useConnectionStore((s) => s.connection === "ready");
  const hasControl = useConnectionStore((s) => s.hasControl());
  const threads = useTeammatesStore((s) => s.threadsById[teammateId]);
  const anchored = useMemo(() => (threads ? anchoredThreads(threads) : []), [threads]);
  const messages = useMemo(() => anchored.map(anchorMessage), [anchored]);

  useEffect(() => {
    if (!ready) {
      return;
    }
    const id = setInterval(() => {
      if (document.visibilityState === "visible") {
        void useTeammatesStore
          .getState()
          .loadThreads(teammateId)
          .catch(() => {});
      }
    }, THREADS_POLL_MS);

    return () => clearInterval(id);
  }, [ready, teammateId]);

  useEffect(() => {
    if (openThreadId) {
      useTeammatesStore.getState().markThreadRead(teammateId, openThreadId);
    }
  }, [teammateId, openThreadId, threads]);

  if (messages.length === 0) {
    return undefined;
  }

  return {
    messages,
    render: (msg) => {
      const thread = anchored.find((t) => t.id === anchorThreadId(msg));
      if (!thread) {
        return null;
      }

      return (
        <ThreadAnchorMessage
          active={thread.id === openThreadId}
          canReply={hasControl}
          msg={msg}
          thread={thread}
          onOpen={() => {
            if (thread.id === openThreadId) {
              return;
            }
            capture("web_teammate_thread_opened", { surface: thread.surface });
            showTeammateThread(teammateId, thread.id);
          }}
        />
      );
    },
  };
}
