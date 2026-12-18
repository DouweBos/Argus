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
import { recordUserMessage } from "../agent/conversation/folded";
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
 * Pass a message the person sent the front desk from `deviceId` to the
 * teammate it opens with. Returns the teammate it went to, or null when the
 * front desk should take it itself.
 */
export async function routeFrontDeskMessage(
  agentId: string,
  message: FrontDeskMessage,
  deviceId: string,
): Promise<Teammate | null> {
  const target = frontDeskTarget(agentId, message.text);
  if (!target) {
    return null;
  }
  const shown = message.displayText ?? message.text;
  recordUserMessage(agentId, shown, {
    author: message.author,
    images: message.images,
  });
  const route = `/teammates/${target.id}`;
  emitHostEvent(`agent:note:${agentId}`, {
    text: `Sent to @${target.handle}`,
    kind: "info",
    route,
  });

  const opened = await openThread(target.id);
  const rest = teammateMention(message.text)?.rest;
  const { submitAgentMessage } = await import("../agent/conversation/actions");
  await submitAgentMessage(
    opened.agent_id,
    {
      text: rest || message.text,
      author: message.author,
      images: message.images,
      fromOwner: message.fromOwner,
    },
    { documents: "worktree" },
  );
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
