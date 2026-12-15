/**
 * Reads a live Actions card: once when it first shows, then every 10 s while
 * its run or checks are pending and it's on screen with the page in front.
 */

import { type RefObject, useEffect, useRef, useState } from "react";
import {
  CI_CARD_POLL_MS,
  ciCardPhase,
  ciUpdatedLabel,
  isChecksCardActive,
  isRunCardActive,
  shouldReadCiCard,
} from "@argus/client-core";
import type { CiChecksCard, CiRunCard } from "@argus/remote-protocol";
import { useConnectionStore } from "../../stores/connection";
import {
  type CiCardEntry,
  type ChecksCardParams,
  checksCardKey,
  type RunCardParams,
  runCardKey,
  useCiCardsStore,
} from "../../stores/ciCards";

function useOnScreen(ref: RefObject<HTMLElement | null>): boolean {
  const [onScreen, setOnScreen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setOnScreen(true);

      return;
    }
    const observer = new IntersectionObserver(([entry]) =>
      setOnScreen(entry?.isIntersecting ?? false),
    );
    observer.observe(el);

    return () => observer.disconnect();
  }, [ref]);

  return onScreen;
}

function usePageVisible(): boolean {
  const [visible, setVisible] = useState(
    () => document.visibilityState === "visible",
  );
  useEffect(() => {
    const onChange = () =>
      setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onChange);

    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);

  return visible;
}

/** Now, ticking each second while `live`. */
function useNow(live: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!live) {
      return;
    }
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);

    return () => clearInterval(id);
  }, [live]);

  return now;
}

export interface LiveCiCard<C> {
  /** Attach to the card's outermost element, so it reads only while on screen. */
  ref: RefObject<HTMLDivElement | null>;
  card?: C;
  /** What to draw: nothing for a scoped grant, the retry row while rate-limited before any read. */
  phase: ReturnType<typeof ciCardPhase>;
  active: boolean;
  /** "Updated 3m ago" while the last read failed. */
  stale?: string;
  /** For elapsed times: ticks each second while active, stops while stale. */
  now: number;
}

function usePolled<C>(
  key: string,
  entry: CiCardEntry<C> | undefined,
  isActive: (card: C) => boolean,
  read: () => void,
): LiveCiCard<C> {
  const ref = useRef<HTMLDivElement | null>(null);
  const onScreen = useOnScreen(ref);
  const pageVisible = usePageVisible();
  const ready = useConnectionStore((s) => s.connection === "ready");
  const card = entry?.card;
  const denied = entry?.failure === "denied";
  // Keep trying a card that has never read; stop once it settles or is refused.
  const active = denied ? false : card ? isActive(card) : true;
  const hasCard = !!card;
  const settled = hasCard || denied;
  const readRef = useRef(read);
  useEffect(() => {
    readRef.current = read;
  });

  useEffect(() => {
    if (
      !ready ||
      !shouldReadCiCard({ read: settled, active, onScreen, pageVisible })
    ) {
      return;
    }
    readRef.current();
    const id = setInterval(() => readRef.current(), CI_CARD_POLL_MS);

    return () => clearInterval(id);
  }, [key, ready, settled, active, onScreen, pageVisible]);

  const readAt = entry?.failure ? entry.readAt : undefined;
  const ticking = useNow(hasCard && (active || readAt !== undefined));

  return {
    ref,
    card,
    phase: ciCardPhase(hasCard, entry?.failure ?? null),
    active: hasCard && active,
    stale: readAt === undefined ? undefined : ciUpdatedLabel(readAt, ticking),
    // Elapsed times stop at the last good read until another lands.
    now: readAt ?? ticking,
  };
}

export function useRunCard(p: RunCardParams): LiveCiCard<CiRunCard> {
  const key = runCardKey(p);
  const entry = useCiCardsStore((s) => s.runs[key]);

  return usePolled(key, entry, isRunCardActive, () =>
    void useCiCardsStore.getState().readRun(p),
  );
}

export function useChecksCard(p: ChecksCardParams): LiveCiCard<CiChecksCard> {
  const key = checksCardKey(p);
  const entry = useCiCardsStore((s) => s.checks[key]);

  return usePolled(key, entry, isChecksCardActive, () =>
    void useCiCardsStore.getState().readChecks(p),
  );
}
