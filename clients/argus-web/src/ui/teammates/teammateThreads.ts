import type { TeammateThread } from "@argus/remote-protocol";
import { threadLastActiveAt } from "./teammateRowText";

/** The teammate's one chat; older hosts don't mark it, so the newest direct thread stands in. */
export function mainThread(threads: readonly TeammateThread[]): TeammateThread | null {
  const live = threads.filter((t) => !t.archived);
  const marked = live.find((t) => t.main === true);
  if (marked) {
    return marked;
  }

  return live
    .filter((t) => t.surface === "direct")
    .reduce<TeammateThread | null>(
      (newest, t) => (!newest || t.created_at > newest.created_at ? t : newest),
      null,
    );
}

/** Everything but the main chat: Slack, Linear and handoff threads and earlier chats, newest message first. */
export function sideThreads(threads: readonly TeammateThread[]): TeammateThread[] {
  const mainId = mainThread(threads)?.id;

  return threads
    .filter((t) => !t.archived && t.id !== mainId)
    .sort((a, b) => threadLastActiveAt(b) - threadLastActiveAt(a));
}
