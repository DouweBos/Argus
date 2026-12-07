/**
 * The muted lines a limit leaves in the chat ("Continuing at 14:00"). Raised
 * as `agent:note:<agentId>`; the embedder appends them with `withNote`.
 */

import type { ConversationNote } from "@argus/remote-protocol";
import { emit } from "./config";

export interface AgentNote {
  text: string;
  kind: ConversationNote["kind"];
}

export function postAgentNote(agentId: string, note: AgentNote): void {
  emit(`agent:note:${agentId}`, note);
}

function clock(at: Date): string {
  return at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/** "Continuing at 14:00", or with the weekday when it isn't today. */
export function continueNoteText(dueAt: number, now = Date.now()): string {
  const due = new Date(dueAt);
  if (due.toDateString() === new Date(now).toDateString()) {
    return `Continuing at ${clock(due)}`;
  }
  // The note is English, so the weekday is too; the time follows the locale.
  const day = due.toLocaleDateString("en-US", { weekday: "long" });

  return `Continuing ${day} at ${clock(due)}`;
}

export function switchedNoteText(accountLabel: string): string {
  return `Switched to the ${accountLabel} account`;
}
