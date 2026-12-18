/**
 * The front desk in the app routes like it does in Slack: a message that
 * starts with another teammate's `@handle` goes to that teammate's chat, the
 * front desk's conversation keeps it with a "Sent to @handle" note, and the
 * device that sent it opens the teammate. See
 * spec/composites/teammate-mentions.md.
 */

import type { Teammate } from "./models";
import type { ImageAttachment } from "../agent/agentService";
import { emitHostEvent } from "@argus/host/bus";
import { appState } from "../../state";
import {
  conversationOf,
  recordUserMessage,
} from "../agent/conversation/folded";
import { teammateMention } from "../slack/routing";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import { isFrontDeskId } from "./frontDeskId";
import { teammateCache } from "./registry";
import { teammatesActive } from "./settings";
import { teammateThreadForSession } from "./threadSessions";
import { openThread } from "./threads";

export interface FrontDeskMessage {
  text: string;
  displayText?: string;
  author?: string;
  images?: ImageAttachment[];
  fromOwner?: boolean;
}

/** The teammate a message to the front desk's agent should go to instead, if any. */
export function frontDeskTarget(
  agentId: string,
  text: string,
): Teammate | null {
  const agent = appState.agents.get(agentId);
  const thread = teammateThreadForSession(agent?.sessionId);
  if (!thread || !isFrontDeskId(thread.teammateId) || !teammatesActive()) {
    return null;
  }
  const mention = teammateMention(text);
  const target = mention
    ? teammateCache().find((t) => t.handle === mention.handle)
    : null;

  return target && target.id !== thread.teammateId ? target : null;
}

/**
 * Where a handed-over message is: the teammate's conversation it went to,
 * scrolled to it when it's already there (a queued one isn't yet).
 */
export function handedOverRoute(
  teammateId: string,
  threadId: string,
  messageId: string | null,
): string {
  const route = `/teammates/${encodeURIComponent(teammateId)}/threads/${encodeURIComponent(threadId)}`;

  return messageId
    ? `${route}?message=${encodeURIComponent(messageId)}`
    : route;
}

function newestUserMessageId(agentId: string): string | null {
  const { messages } = conversationOf(agentId);
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]!.role === "user") {
      return messages[i]!.id;
    }
  }

  return null;
}

/**
 * Pass a message the person sent the front desk from `deviceId` to the
 * teammate it opens with. Returns the teammate it went to, or null when the
 * front desk should take it itself.
 */
export async function routeFrontDeskMessage(
  agentId: string,
  message: FrontDeskMessage,
  deviceId: string,
  documents: "anywhere" | "worktree" = "worktree",
): Promise<Teammate | null> {
  const target = frontDeskTarget(agentId, message.text);
  if (!target) {
    return null;
  }
  const opened = await openThread(target.id);
  const rest = teammateMention(message.text)?.rest;
  const { submitAgentMessage } = await import("../agent/conversation/actions");
  const before = newestUserMessageId(opened.agent_id);
  const { queued } = await submitAgentMessage(
    opened.agent_id,
    {
      text: rest || message.text,
      author: message.author,
      images: message.images,
      fromOwner: message.fromOwner,
    },
    { documents },
  );
  // Recorded once the teammate has it: a failed hand-off leaves nothing behind to send twice.
  recordUserMessage(agentId, message.displayText ?? message.text, {
    author: message.author,
    images: message.images,
  });
  // At the message only when it landed as a new one: queued, or steered into
  // a running turn without a bubble of its own, the conversation alone.
  const after = queued ? null : newestUserMessageId(opened.agent_id);
  const route = handedOverRoute(
    target.id,
    opened.thread.id,
    after !== before ? after : null,
  );
  emitHostEvent(`agent:note:${agentId}`, {
    text: `Sent to @${target.handle}`,
    kind: "info",
    route,
  });
  emitHostEvent("assistant:navigate", {
    route,
    client: null,
    device_id: deviceId,
  });
  telemetryCapture("teammate_mentioned", {
    surface: "front_desk",
    resolved: true,
  });

  return target;
}
