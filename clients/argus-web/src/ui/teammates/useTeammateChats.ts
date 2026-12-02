/**
 * Opens a teammate's main chat and the thread the route puts beside it.
 * Opening starts or wakes an agent, so it needs control; without it the
 * transcripts are read from the thread list.
 */

import type { TeammateThread } from "@argus/remote-protocol";
import { useEffect, useMemo, useRef, useState } from "react";
import { describeError } from "@argus/client-core";
import { appNavigate } from "../../routing/router";
import { useConnectionStore } from "../../stores/connection";
import { useTeammatesStore } from "../../stores/teammates";
import { mainThread, sideThreads } from "./teammateThreads";

export interface TeammateChat {
  threadId: string;
  agentId: string;
}

export function showTeammateThread(teammateId: string, threadId: string | null): void {
  appNavigate({ name: "teammate", teammateId, page: "chat", threadId });
}

export function useTeammateChats(teammateId: string, routeThreadId: string | null) {
  const ready = useConnectionStore((s) => s.connection === "ready");
  const hasControl = useConnectionStore((s) => s.hasControl());
  const threads = useTeammatesStore((s) => s.threadsById[teammateId]);
  const openedMain = useTeammatesStore((s) => {
    const id = s.mainOpenedById[teammateId];

    return id ? s.openedByThread[id] : undefined;
  });
  const store = useTeammatesStore.getState;
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [creating, setCreating] = useState(false);

  const hostMain = useMemo(() => (threads ? mainThread(threads) : null), [threads]);
  const side = useMemo(() => (threads ? sideThreads(threads) : []), [threads]);
  const hostMainId = hostMain?.id ?? null;
  const openedKey = useRef<string | null>(null);

  useEffect(() => {
    if (!ready) {
      return;
    }
    void store()
      .loadThreads(teammateId)
      .catch(() => {});
  }, [ready, teammateId, store]);

  useEffect(() => {
    if (!ready || !hasControl) {
      openedKey.current = null;
      return;
    }
    // Once per visit, then again only when a rollover or a fresh start elsewhere moves the chat on.
    const key = `${teammateId}:${attempt}`;
    const current = store().mainOpenedById[teammateId];
    if (openedKey.current === key && (!hostMainId || hostMainId === current)) {
      return;
    }
    openedKey.current = key;
    setFailed(null);
    store()
      .openThread(teammateId, null)
      .catch((err: unknown) => setFailed(describeError(err)));
  }, [ready, hasControl, teammateId, store, attempt, hostMainId]);

  const mainId = openedMain?.thread.id ?? hostMain?.id ?? null;
  const sideId = routeThreadId && routeThreadId !== mainId ? routeThreadId : null;
  const openedSide = useTeammatesStore((s) => (sideId ? s.openedByThread[sideId] : undefined));
  const [sideFailed, setSideFailed] = useState<string | null>(null);

  useEffect(() => {
    if (!ready || !hasControl || !sideId) {
      return;
    }
    setSideFailed(null);
    store()
      .openThread(teammateId, sideId)
      .catch((err: unknown) => setSideFailed(describeError(err)));
  }, [ready, hasControl, teammateId, sideId, store]);

  const readOnly = (thread: TeammateThread | null | undefined): TeammateChat | null =>
    !hasControl && thread ? { threadId: thread.id, agentId: thread.agent_id } : null;
  const main: TeammateChat | null = openedMain
    ? { threadId: openedMain.thread.id, agentId: openedMain.agent_id }
    : readOnly(hostMain);
  const sideChat: TeammateChat | null = openedSide
    ? { threadId: openedSide.thread.id, agentId: openedSide.agent_id }
    : readOnly(threads?.find((t) => t.id === sideId));

  const startFresh = async () => {
    setCreating(true);
    try {
      await store().openThread(teammateId, null, true);
      if (routeThreadId) {
        showTeammateThread(teammateId, null);
      }
    } catch (err) {
      setFailed(describeError(err));
    } finally {
      setCreating(false);
    }
  };

  const archive = async (id: string) => {
    if ((await store().archiveThread(teammateId, id)) && id === sideId) {
      appNavigate(
        { name: "teammate", teammateId, page: "chat", threadId: null },
        { replace: true },
      );
    }
  };

  return {
    hasControl,
    loaded: threads !== undefined,
    main,
    failed,
    retry: () => setAttempt((n) => n + 1),
    sideId,
    side: sideChat,
    sideThread: (sideId && threads?.find((t) => t.id === sideId)) || openedSide?.thread || null,
    sideFailed,
    sideThreads: side,
    /** The chat it started fresh from, for the bar above the main chat. */
    earlier: side.find((t) => t.surface === "direct") ?? null,
    creating,
    startFresh,
    archive,
  };
}
