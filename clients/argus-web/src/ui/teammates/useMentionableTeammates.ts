/**
 * The teammates a person's `@handle` can name: every one, paused or not, or
 * none while teammates are off. Loads the list once if nothing has yet, so
 * the Assistant's composer and a transcript work without the teammates screen.
 */

import { useEffect, useMemo } from "react";
import type { Teammate } from "@argus/remote-protocol";
import { useConnectionStore } from "../../stores/connection";
import { useTeammatesStore } from "../../stores/teammates";

const NONE: Teammate[] = [];
let loading: Promise<void> | null = null;

export function useMentionableTeammates(): Teammate[] {
  const loaded = useTeammatesStore((s) => s.load.loaded);
  const enabled = useTeammatesStore((s) => s.enabled);
  const summaries = useTeammatesStore((s) => s.summaries);
  const connected = useConnectionStore((s) => s.transport !== null);

  useEffect(() => {
    if (loaded || !connected || loading) {
      return;
    }
    loading = useTeammatesStore
      .getState()
      .refresh({ background: true })
      .catch(() => {})
      .finally(() => {
        loading = null;
      });
  }, [loaded, connected]);

  return useMemo(
    () => (enabled ? summaries.map((s) => s.teammate) : NONE),
    [enabled, summaries],
  );
}

/** Each mentionable teammate by handle, for `@handle` pills in what a person typed. */
export function useTeammatesByHandle(): ReadonlyMap<string, Teammate> {
  const teammates = useMentionableTeammates();

  return useMemo(() => {
    const byHandle = new Map<string, Teammate>();
    for (const teammate of teammates) {
      if (!byHandle.has(teammate.handle)) {
        byHandle.set(teammate.handle, teammate);
      }
    }

    return byHandle;
  }, [teammates]);
}

/** Each mentionable teammate by id, for the teammates a sent message recorded. */
export function useTeammatesById(): ReadonlyMap<string, Teammate> {
  const teammates = useMentionableTeammates();

  return useMemo(
    () => new Map(teammates.map((teammate) => [teammate.id, teammate])),
    [teammates],
  );
}
