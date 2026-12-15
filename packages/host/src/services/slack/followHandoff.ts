/**
 * The front desk passing a follow request on. It never follows anything
 * itself: the request goes to the teammate already following related items,
 * or the one named, as a conversation bound to the same Slack thread, so that
 * teammate follows on its own duty and confirms under its own name. When it
 * can't tell, the asker alone gets a pick of teammates with a signal duty.
 *
 * Whose authority the request carries comes from who wrote the Slack message,
 * never from the front desk: the owner's message makes the teammate's turn the
 * owner's, anyone else's goes to the owner to accept.
 */

import type { SlackBlock } from "./api";
import type { ThreadBridge } from "./bridge";
import type { SlackBotDeps } from "./deps";
import type { SlackAction } from "./events";
import type { FollowAsk, SlackThread } from "./threads";
import type { FollowCandidate, FollowTarget } from "../teammate/followRouting";
import { warn } from "@argus/host/logger";
import { parseFollowLink } from "../signals/follows/links";
import { answerClicker, postToAsker, replaceClicked } from "./askerOnly";
import { slackTextToPlain } from "./routing";

export const ACTION_FOLLOW_TO = "argus_follow_to";
export const NEW_TEAMMATE_URL = "argus://teammates/gallery";

/** What the front desk is told happened, so it ends its turn without a word. */
export type FollowRouteOutcome =
  | { kind: "handed_off"; handle: string }
  | { kind: "no_teammate" }
  | { kind: "picker"; candidates: number };

interface Where {
  channel: string;
  threadTs: string;
}

const URL_IN_TEXT = /https?:\/\/[^\s<>|)]+/g;

/** The first followable link in the message; null leaves the thread itself. */
export function linkInMessage(text: string): FollowTarget | null {
  for (const match of slackTextToPlain(text).matchAll(URL_IN_TEXT)) {
    try {
      return parseFollowLink(match[0]);
    } catch {
      // Not something Argus follows; try the next one.
    }
  }

  return null;
}

/** `@handle` tokens anywhere in the message, in order. */
export function handlesIn(text: string): string[] {
  return [...text.matchAll(/(?:^|\s)@([a-z0-9][a-z0-9-]{0,31})\b/g)].map(
    (m) => m[1]!,
  );
}

export function followPicker(candidates: FollowCandidate[]): {
  text: string;
  blocks: SlackBlock[];
} {
  if (candidates.length === 0) {
    const text = `No teammate can follow this yet: none has a signal duty. <${NEW_TEAMMATE_URL}|New Teammate in Argus>`;

    return {
      text,
      blocks: [{ type: "section", text: { type: "mrkdwn", text } }],
    };
  }
  const text = "Which teammate should follow this?";

  return {
    text,
    blocks: [
      { type: "section", text: { type: "mrkdwn", text } },
      {
        type: "actions",
        elements: candidates.slice(0, 25).map((c) => ({
          type: "button",
          action_id: `${ACTION_FOLLOW_TO}:${c.id}`,
          text: { type: "plain_text", text: `@${c.handle}`.slice(0, 75) },
          value: c.handle,
        })),
      },
    ],
  };
}

export function sentTo(handle: string): { text: string; blocks: SlackBlock[] } {
  const text = `Sent to @${handle}`;

  return {
    text,
    blocks: [{ type: "section", text: { type: "mrkdwn", text } }],
  };
}

export class FollowHandoff {
  constructor(
    private readonly deps: SlackBotDeps,
    private readonly bridge: ThreadBridge,
  ) {}

  /** The front desk's request, from its conversation bound to `thread`. */
  async route(
    thread: SlackThread,
    opts: { handle: string | null; deskAgentId: string | null },
  ): Promise<FollowRouteOutcome> {
    const ask = thread.lastAsk;
    if (!ask) {
      throw "There's no Slack message here to route.";
    }
    const named = this.namedTeammate(ask.text, opts.handle);
    const fromOwner = this.isOwner(ask.user);
    if (named) {
      await this.handOff(thread, ask, named);
      this.silence(opts.deskAgentId);
      this.deps.telemetry.followRouted({
        outcome: "named",
        from_owner: fromOwner,
      });

      return { kind: "handed_off", handle: named.handle };
    }
    const target = await this.targetOf(thread, ask);
    const candidates =
      (await this.deps.followCandidates?.(
        target,
        await this.context(thread, ask),
      )) ?? [];
    const related = candidates.filter((c) => c.related);
    if (related.length === 1) {
      await this.handOff(thread, ask, related[0]!);
      this.silence(opts.deskAgentId);
      this.deps.telemetry.followRouted({
        outcome: "related",
        from_owner: fromOwner,
      });

      return { kind: "handed_off", handle: related[0]!.handle };
    }
    const where = { channel: thread.channel, threadTs: thread.threadTs };
    if (candidates.length > 0) {
      this.deps.threads.put(thread.channel, thread.threadTs, {
        followAsk: ask,
      });
    }
    await postToAsker(this.deps, where, ask.user, followPicker(candidates));
    this.silence(opts.deskAgentId);
    this.deps.telemetry.followRouted({
      outcome: candidates.length > 0 ? "picker" : "no_teammate",
      from_owner: fromOwner,
    });

    return candidates.length > 0
      ? { kind: "picker", candidates: candidates.length }
      : { kind: "no_teammate" };
  }

  isAction(actionId: string): boolean {
    return actionId.startsWith(`${ACTION_FOLLOW_TO}:`);
  }

  /** The asker picked a teammate on the message only they see. */
  async picked(action: SlackAction, where: Where): Promise<void> {
    const thread = this.waitingAsk(action, where);
    const ask = thread?.followAsk;
    const teammateId = action.actionId.slice(ACTION_FOLLOW_TO.length + 1);
    const teammate = this.deps.teammateByHandle?.(action.value);
    if (!thread || !ask) {
      await answerClicker(
        this.deps,
        action,
        where,
        "That request isn't waiting any more.",
      );

      return;
    }
    if (!teammate || teammate.id !== teammateId) {
      await answerClicker(
        this.deps,
        action,
        where,
        `@${action.value} isn't a teammate any more. Pick another one.`,
      );

      return;
    }
    try {
      await replaceClicked(this.deps, action, sentTo(action.value));
    } catch (e) {
      warn(`[slack] couldn't update the teammate picker: ${String(e)}`);
    }
    this.deps.threads.put(thread.channel, thread.threadTs, { followAsk: null });
    await this.handOff(thread, ask, { ...teammate, handle: action.value });
    this.deps.telemetry.followRouted({
      outcome: "picked",
      from_owner: this.isOwner(ask.user),
    });
  }

  private isOwner(user: string): boolean {
    return user === this.deps.config().owner?.user_id;
  }

  /** Called once the request is on its way, so a failure still reaches the thread through the front desk. */
  private silence(agentId: string | null): void {
    if (agentId) {
      this.bridge.silence(agentId);
    }
  }

  /** The handle the front desk passed, else the first `@handle` in the message that is a teammate. */
  private namedTeammate(
    text: string,
    handle: string | null,
  ): { id: string; name: string; handle: string } | null {
    if (handle) {
      const clean = handle.replace(/^@/, "").trim();
      const found = this.deps.teammateByHandle?.(clean);
      if (!found) {
        throw `No teammate is called @${clean}.`;
      }

      return { ...found, handle: clean };
    }
    for (const h of handlesIn(text)) {
      const found = this.deps.teammateByHandle?.(h);
      if (found) {
        return { ...found, handle: h };
      }
    }

    return null;
  }

  /** A link in the message, else the thread the front desk was tagged in. */
  private async targetOf(
    thread: SlackThread,
    ask: FollowAsk,
  ): Promise<FollowTarget> {
    const linked = linkInMessage(ask.text);
    if (linked) {
      return linked;
    }
    const url =
      (await this.deps.api
        .permalink(thread.channel, thread.threadTs)
        .catch(() => null)) ??
      `https://slack.com/archives/${thread.channel}/p${thread.threadTs.replace(".", "")}`;

    return {
      kind: "slack_thread",
      url,
      ref: {
        team_id: this.deps.identity()?.teamId,
        channel: thread.channel,
        thread_ts: thread.threadTs,
      },
    };
  }

  /** The request and the thread's first message, for followed PRs' feature terms. */
  private async context(thread: SlackThread, ask: FollowAsk): Promise<string> {
    const replies = await this.deps.api
      .threadReplies(thread.channel, thread.threadTs, 1)
      .catch(() => []);
    const root = replies[0]?.text ?? "";

    return `${slackTextToPlain(root)}\n${ask.text}`;
  }

  /** A fresh conversation with the teammate, bound to this Slack thread, on the asker's authority. */
  private async handOff(
    thread: SlackThread,
    ask: FollowAsk,
    teammate: { id: string; name: string; handle: string },
  ): Promise<void> {
    const where = { channel: thread.channel, threadTs: thread.threadTs };
    const target = await this.targetOf(thread, ask);
    if (!this.deps.startTeammate) {
      throw "Teammates can't be reached from Slack here.";
    }
    const started = await this.deps.startTeammate(teammate.id);
    const bound = this.deps.threads.put(thread.channel, thread.threadTs, {
      sessionId: started.sessionId,
      agentId: started.agentId,
      resumeRef: null,
      repoRoot: null,
      followAsk: null,
      teammate: {
        teammateId: teammate.id,
        threadId: started.threadId,
        name: teammate.name,
      },
    });
    const [author, link] = await Promise.all([
      this.deps.api.userName(ask.user).catch(() => null),
      this.deps.api.permalink(thread.channel, ask.ts).catch(() => null),
    ]);
    const what =
      target.kind === "slack_thread" && target.ref.thread_ts === thread.threadTs
        ? `this Slack thread (${target.url})`
        : target.url;
    const text = [
      `The front desk passed you this follow request from Slack: "${ask.text}"`,
      "",
      `Follow ${what} on your own signal duty with \`follow\`, with a one-line reason from what they asked. Then confirm in one line; this thread sees your reply.`,
    ].join("\n");
    const sent = await this.deps.continueSession(
      bound,
      text,
      [],
      author ? `${author} (Slack)` : "Slack",
      link,
      this.isOwner(ask.user),
    );
    if (!sent) {
      await this.deps.api
        .postMessage({ ...where, text: `${teammate.name} couldn't start.` })
        .catch(() => undefined);

      return;
    }
    const next = this.deps.threads.put(thread.channel, thread.threadTs, {
      agentId: sent.agentId,
      lastAsk: ask,
    });
    await this.bridge.beginTurn(next, ask.ts);
  }

  /**
   * The thread whose request waits on this pick. Slack may leave the thread
   * out of an ephemeral click: then the clicker's latest one in the channel.
   */
  private waitingAsk(action: SlackAction, where: Where): SlackThread | null {
    const thread = this.deps.threads.get(where.channel, where.threadTs);
    if (thread?.followAsk) {
      return thread;
    }

    return (
      this.deps.threads
        .all()
        .filter(
          (t) =>
            t.channel === action.channel && t.followAsk?.user === action.user,
        )
        .sort((a, b) => b.updatedAt - a.updatedAt)[0] ?? null
    );
  }
}
