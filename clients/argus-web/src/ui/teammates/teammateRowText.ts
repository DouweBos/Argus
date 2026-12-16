import type { TeammateSummary, TeammateThread } from "@argus/remote-protocol";

/** The inbox row's second line: what it is doing, else the conversation touched last, else who it is. */
export function teammatePreview(summary: TeammateSummary): string {
  if (summary.working) {
    return `Working on ${summary.working_duty?.trim() || "a duty"}`;
  }
  const last = summary.latest_thread ? threadLastMessage(summary.latest_thread) : "";
  if (last) {
    return last;
  }

  return summary.teammate.tagline.trim() || "No conversations yet";
}

/** Where the conversation the row previews came from, when it's a Slack, Linear or handoff thread. */
export function teammatePreviewSurface(
  summary: TeammateSummary,
): "handoff" | "linear" | "slack" | null {
  const thread = summary.latest_thread;
  if (summary.working || !thread || !threadLastMessage(thread) || thread.main || thread.surface === "direct") {
    return null;
  }

  return thread.surface;
}

/** What either side said last; older hosts only know the first message. */
export function threadLastMessage(thread: TeammateThread): string {
  return (thread.last_message ?? thread.title).trim() || thread.title.trim();
}

/** When either side last said something; older hosts only know when it was opened. */
export function threadLastActiveAt(thread: TeammateThread): number {
  return thread.last_message_at ?? thread.last_opened_at;
}

/** When it last did anything: a duty ran or someone said something to it. */
export function teammateLastActivityAt(summary: TeammateSummary): number | null {
  const thread = summary.latest_thread;
  const times = [summary.last_run_at, thread ? threadLastActiveAt(thread) : null].filter(
    (t): t is number => typeof t === "number",
  );

  return times.length ? Math.max(...times) : null;
}
