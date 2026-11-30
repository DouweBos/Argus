/** Teammates kept fresh while something shows them: the host pushes no teammate events, so it polls. */

import { useCallback } from "react";
import { useConnectionStore } from "../../stores/connection";
import { useTeammatesStore } from "../../stores/teammates";
import { INBOX_REFRESH_MS } from "../automations/useInbox";
import { useLiveRefresh } from "../useLiveRefresh";

/** The list, polled like the automations list: duties run without telling the browser. */
export function useTeammatesRefresh(
  ready: boolean,
  intervalMs: number = INBOX_REFRESH_MS,
): void {
  const poll = useCallback(
    () =>
      void useTeammatesStore
        .getState()
        .refresh({ background: true })
        .catch(() => {}),
    [],
  );
  useLiveRefresh(ready, poll, intervalMs);
}

/** Teammates with an unread message, polling in the background like the inbox badge. */
export function useUnreadTeammatesBadge(): number {
  const ready = useConnectionStore((s) => s.connection === "ready");
  useTeammatesRefresh(ready, 30_000);

  return useTeammatesStore(
    (s) => s.summaries.filter((t) => t.has_unread_report).length,
  );
}
