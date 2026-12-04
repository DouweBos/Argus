/**
 * Which calls wait on the user, and the sub-agent ones lifted to the
 * transcript's foot: nested deep in an Agent call they'd otherwise go unseen.
 */

import type { RemoteMessage, RemoteToolCall } from "../../lib/protocol";
import { parseSecretRequest } from "../../lib/secretRequest";

export interface PendingState {
  prompts: Record<string, unknown>;
  answered: Record<string, true>;
}

/** A live call still waiting on a decision; the live prompt counts even when the snapshot lags. */
export function isCallPending(
  agentId: string,
  tc: RemoteToolCall,
  live: boolean,
  { prompts, answered }: PendingState,
): boolean {
  const key = `${agentId}:${tc.id}`;

  return (
    live &&
    !answered[key] &&
    (tc.status === "pending" || !!tc.pending_permission || prompts[key] != null)
  );
}

/** Pending calls nested under any message's calls, at any depth, in transcript order. */
export function pendingSubagentCalls(
  messages: RemoteMessage[],
  isPending: (tc: RemoteToolCall) => boolean,
): RemoteToolCall[] {
  const found: RemoteToolCall[] = [];
  const walk = (tc: RemoteToolCall) => {
    for (const child of tc.children ?? []) {
      if (child.kind === "tool_use") {
        if (isPending(child.tool_call)) {
          found.push(child.tool_call);
        }
        walk(child.tool_call);
      }
    }
  };
  for (const m of messages) {
    m.tool_calls.forEach(walk);
  }

  return found;
}

/** What a pending call asks for, worded as the native apps head it. */
export function promptTitle(tc: RemoteToolCall): string {
  if (parseSecretRequest(tc.name, tc.input)) {
    return "The agent needs a secret";
  }
  if (tc.name === "AskUserQuestion") {
    return "Question from the agent";
  }
  if (tc.name === "ExitPlanMode" && typeof tc.input.plan === "string") {
    return "Plan ready for review";
  }

  return "Permission needed";
}
