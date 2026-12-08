/**
 * Deletes and moves wait for the user's yes in the chat: the first call hands
 * back a token, and only a call after the user has spoken again may use it.
 */

import crypto from "node:crypto";
import { appState } from "../../state";

let userMessages = 0;
const pending = new Map<string, { key: string; at: number }>();

/** Called for every message sent to an agent; counts the assistant's. */
export function noteAssistantMessage(sessionId: string | null | undefined) {
  if (appState.sessions.get(sessionId ?? "")?.kind === "assistant") {
    userMessages++;
  }
}

/** Test seam. */
export function resetConfirmations(): void {
  userMessages = 0;
  pending.clear();
}

/**
 * Null when the user already said yes to exactly this; otherwise what to
 * tell the assistant to ask them.
 */
export function confirmationNeeded(
  tool: string,
  args: Record<string, unknown>,
  token: string | undefined,
  question: string,
): string | null {
  const key = JSON.stringify([tool, args]);
  const entry = token ? pending.get(token) : undefined;
  if (entry?.key === key) {
    if (userMessages > entry.at) {
      pending.delete(token!);

      return null;
    }

    return `Not done: the user hasn't answered yet. Ask them "${question}" and wait for their reply before calling ${tool} again with confirmation "${token}".`;
  }
  const issued = crypto.randomBytes(4).toString("hex");
  pending.set(issued, { key, at: userMessages });

  return `Not done yet: this needs the user's go-ahead. Ask them in one line: "${question}" If they say yes, call ${tool} again with the same arguments and confirmation "${issued}". If they say no, leave it.`;
}
