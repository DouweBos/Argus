/**
 * The agent banners and pushes for the conversations the host folds: a banner
 * on this machine when no Argus window is focused, and a push to the phones.
 */

import type { ThreadSessionRef } from "../../teammate/threadSessions";
import type { ConversationMessage } from "@argus/conversation/types";
import path from "node:path";
import { hostPlatform } from "@argus/host/platform";
import { appState } from "../../../state";
import { reportPreview } from "../../automation/reportPreview";
import {
  type AgentNotificationInput,
  presentNotification,
  showAgentNotification,
} from "../../notifications/osNotification";
import { isSecretRequestTool } from "../../secretRequest/toolName";
import { capture as telemetryCapture } from "../../telemetry/telemetry";
import { isSessionOnScreen } from "../warmPolicy";

const MIN_TURN_DURATION_MS = 10_000;

/** Whichever path notices a prompt first wins; the other is a no-op. */
const notified = new Set<string>();

interface Context {
  name: string;
  project: string;
  sessionId: string | null;
  sessionName: string;
}

function context(sessionId: string | null, title?: string): Context {
  const session = sessionId ? appState.sessions.get(sessionId) : undefined;

  return {
    sessionId,
    sessionName: session?.display_name ?? session?.branch ?? "session",
    project: session?.repo_root
      ? path.basename(session.repo_root) || "Project"
      : "Project",
    name: title?.trim() ? title : "Agent",
  };
}

function dispatch(input: AgentNotificationInput): void {
  // A banner here only when nobody is looking at an Argus window; a headless
  // host has no banners at all, so its phones are who get told.
  showAgentNotification(input, { showLocal: !hostPlatform().isForeground() });
}

function claim(agentId: string, toolUseId: string): boolean {
  const key = `${agentId}:${toolUseId}`;
  if (notified.has(key)) {
    return false;
  }
  notified.add(key);
  if (notified.size > 500) {
    notified.delete(notified.values().next().value as string);
  }

  return true;
}

export function notifyFinished(
  agentId: string,
  sessionId: string | null,
  title: string | undefined,
  durationMs: number,
  failed: boolean,
): void {
  if (!failed && durationMs < MIN_TURN_DURATION_MS) {
    return;
  }
  const ctx = context(sessionId, title);
  const seconds = Math.max(1, Math.round(durationMs / 1000));
  dispatch({
    agent_id: agentId,
    session_id: sessionId,
    tool_use_id: null,
    tool_name: null,
    kind: failed ? "failed" : "finished",
    title: failed
      ? `${ctx.project} agent failed`
      : `${ctx.project} agent finished`,
    body: failed
      ? `${ctx.sessionName} - ${ctx.name} ended with an error`
      : `${ctx.sessionName} - ${ctx.name} completed in ${seconds}s`,
  });
}

export function notifyPrompt(
  agentId: string,
  sessionId: string | null,
  title: string | undefined,
  toolUseId: string,
  toolName: string,
  permission: boolean,
): void {
  if (!claim(agentId, toolUseId)) {
    return;
  }
  const ctx = context(sessionId, title);
  let what = `requested ${toolName}`;
  const secret = isSecretRequestTool(toolName);
  if (secret) {
    what = "asked you for a secret";
  } else if (!permission) {
    what =
      toolName === "ExitPlanMode"
        ? "wants to run its plan by you"
        : "asked you a question";
  }
  dispatch({
    agent_id: agentId,
    session_id: sessionId,
    tool_use_id: toolUseId,
    tool_name: toolName,
    kind: "permission",
    title:
      permission && !secret
        ? `${ctx.project} agent needs approval`
        : `${ctx.project} agent needs you`,
    body: `${ctx.sessionName} - ${ctx.name} ${what}`,
  });
}

/**
 * A teammate wrote in its chat: a message from it, whatever the turn took.
 * Stays quiet while someone is looking at that chat, and for threads another
 * surface (Slack, Linear, a teammate) is having with it, unless a duty
 * report landed there.
 */
export function notifyTeammateMessage(
  agentId: string,
  sessionId: string,
  thread: ThreadSessionRef,
  messages: readonly ConversationMessage[],
  failed: boolean,
): void {
  const { prompt, reply } = lastTurn(messages);
  const duty = prompt?.dutyRun;
  if ((thread.surface !== "direct" && !duty) || (!reply && !failed)) {
    return;
  }
  if (isSessionOnScreen(sessionId)) {
    import("../../teammate/summaries")
      .then((m) => m.markTeammateReportsRead(thread.teammateId))
      .catch(() => undefined);

    return;
  }
  const name = appState.sessions.get(sessionId)?.display_name || "Teammate";
  const dutyOutcome = duty?.status === "failed" ? "failed" : "finished";
  const preview = reply
    ? reportPreview({ report_blocks: null, report_markdown: reply })
    : null;
  presentNotification(
    {
      agent_id: agentId,
      session_id: sessionId,
      tool_use_id: null,
      kind: failed ? "failed" : "finished",
      title: duty ? `${name} - ${duty.automationName} ${dutyOutcome}` : name,
      body: preview ?? "Couldn't finish replying",
      teammate_id: thread.teammateId,
      thread_id: thread.threadId,
      actions: [],
    },
    { showLocal: !hostPlatform().isForeground() },
  );
  telemetryCapture("teammate_message_notified", {
    duty: Boolean(duty),
    failed,
  });
}

/** The turn's prompt and the last text the agent wrote after it. */
function lastTurn(messages: readonly ConversationMessage[]): {
  prompt: ConversationMessage | null;
  reply: string | null;
} {
  let reply: string | null = null;
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]!;
    if (message.role === "user") {
      return { prompt: message, reply };
    }
    const text = message.textBlocks.join("\n").trim();
    if (message.role === "assistant" && text && reply === null) {
      reply = text;
    }
  }

  return { prompt: null, reply };
}
