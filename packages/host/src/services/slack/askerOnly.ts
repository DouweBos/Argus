/**
 * Messages only the person who asked sees: Argus's questions and cards are
 * theirs to answer, so they don't fill the thread or anyone else's view.
 */

import type { SlackBlock } from "./api";
import type { SlackBotDeps } from "./deps";
import type { SlackAction } from "./events";
import type { SlackThread } from "./threads";
import { warn } from "@argus/host/logger";

interface Where {
  channel: string;
  threadTs: string;
}

interface Message {
  text: string;
  blocks?: SlackBlock[];
}

/** Whoever started the thread, else the workspace owner. */
export function askerOf(
  deps: SlackBotDeps,
  thread: Pick<SlackThread, "startedBy"> | null,
): string | null {
  return thread?.startedBy ?? deps.config().owner?.user_id ?? null;
}

/** Only `user` sees it; in the thread for everyone when Slack refuses. */
export async function postToAsker(
  deps: SlackBotDeps,
  where: Where,
  user: string | null,
  message: Message,
): Promise<void> {
  if (user) {
    try {
      await deps.api.postEphemeral({ ...where, user, ...message });

      return;
    } catch (e) {
      warn(`[slack] couldn't post to the asker: ${String(e)}`);
    }
  }
  await deps.api.postMessage({ ...where, ...message });
}

/** Replaces the clicked message; an ephemeral one only through its response_url. */
export async function replaceClicked(
  deps: SlackBotDeps,
  action: SlackAction,
  message: { text: string; blocks: SlackBlock[] },
): Promise<void> {
  if (action.ephemeral && action.responseUrl) {
    await deps.api.respond(action.responseUrl, message);

    return;
  }
  await deps.api.updateMessage({
    channel: action.channel,
    ts: action.messageTs,
    ...message,
  });
}

/** A note on a click, only for the clicker. */
export async function answerClicker(
  deps: SlackBotDeps,
  action: SlackAction,
  where: Where,
  text: string,
): Promise<void> {
  try {
    await postToAsker(deps, where, action.user, { text });
  } catch (e) {
    warn(`[slack] couldn't answer the click: ${String(e)}`);
  }
}
