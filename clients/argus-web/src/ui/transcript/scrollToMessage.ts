/** Scrolling a transcript to one of its messages, by its `data-message-id`. */

import { useEffect } from "react";

/** How long a route's message may take to load before the scroll gives up. */
const LOAD_WAIT_MS = 10_000;

/** Brings a loaded message into view; one not loaded yet stays where it is. */
export function scrollToMessage(
  id: string,
  behavior: ScrollBehavior = "smooth",
): boolean {
  const row = document.querySelector(`[data-message-id="${CSS.escape(id)}"]`);
  row?.scrollIntoView({ block: "center", behavior });

  return row != null;
}

/**
 * Scrolls to `messageId` once per navigation, as soon as its row renders. A
 * message that does not load in time (older than the loaded page) is skipped.
 */
export function useScrollToMessage(messageId: string | null | undefined): void {
  useEffect(() => {
    if (!messageId || scrollToMessage(messageId, "auto")) {
      return;
    }
    let timer = 0;
    const observer = new MutationObserver(() => {
      if (scrollToMessage(messageId, "auto")) {
        stop();
      }
    });
    const stop = () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
    timer = window.setTimeout(stop, LOAD_WAIT_MS);
    observer.observe(document.body, { childList: true, subtree: true });

    return stop;
  }, [messageId]);
}
