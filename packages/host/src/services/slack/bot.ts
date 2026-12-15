/**
 * Slack in: mentions, DMs and thread replies become agent work, and the
 * buttons Argus posted come back as answers. Every path checks the sender
 * against the allowlist first; Slack output for the agent's turn is the
 * bridge's job.
 */

import type { MessageKind, SlackBotDeps } from "./deps";
import type { SlackEnvelope } from "./events";
import type { SlackFileRef, SlackThread } from "./threads";
import { warn } from "@argus/host/logger";
import {
  claimAttempt,
  isAllowed,
  MAX_CLAIM_ATTEMPTS,
  REFUSAL,
  UNCLAIMED,
} from "./access";
import { answerClicker, postToAsker, replaceClicked } from "./askerOnly";
import { downloadImages, IMAGE_TYPES, withFileNotes } from "./attachments";
import {
  ACTION_ALLOW,
  ACTION_DELETE_SESSION,
  ACTION_LEAVE_THREAD,
  ACTION_DENY,
  ACTION_PICK_PROJECT,
  ACTION_RESUME,
  pickedProject,
  projectPicker,
  projectToken,
} from "./blocks";
import { ThreadBridge } from "./bridge";
import { parseEnvelope, type SlackAction, type SlackMessage } from "./events";
import { FollowHandoff } from "./followHandoff";
import { isProposalAction, ProposalCards } from "./proposalCards";
import {
  closestTeammate,
  mentionsSomeoneElse,
  namesHandle,
  projectHints,
  routeMessage,
  slackTextToPlain,
  stripBotMention,
  teammateMention,
  withMentionNames,
} from "./routing";
import { newClaimCode } from "./store";
import { ThreadButtons } from "./threadButtons";
import { mentionContext, type ThreadSoFar } from "./threadContext";

const SEEN_LIMIT = 1000;

interface Where {
  channel: string;
  threadTs: string;
}

export class SlackBot {
  readonly bridge: ThreadBridge;
  readonly cards: ProposalCards;
  readonly followHandoff: FollowHandoff;
  private readonly buttons: ThreadButtons;
  private seen = new Set<string>();
  private refused = new Set<string>();
  private claimMisses = 0;

  constructor(private readonly deps: SlackBotDeps) {
    this.bridge = new ThreadBridge(deps);
    this.buttons = new ThreadButtons(deps, this.bridge);
    this.followHandoff = new FollowHandoff(deps, this.bridge);
    this.cards = new ProposalCards(deps, (thread, text) =>
      this.tellTeammate(thread, text),
    );
  }

  /** Every host event: agent output for the threads, proposals for the cards. */
  handleHostEvent(channel: string, payload: unknown): void {
    if (channel === "proposal:created") {
      const p = payload as { id?: string; run_id?: string };
      if (p.id && p.run_id) {
        this.cards.proposalCreated(p.id, p.run_id).catch(() => undefined);
      }

      return;
    }
    if (channel.startsWith("agent:")) {
      this.bridge.handleHostEvent(channel, payload);
      this.cards.handleHostEvent(channel, payload);
    }
  }

  /** One Socket Mode envelope. Never throws. */
  async handleEnvelope(envelope: SlackEnvelope): Promise<void> {
    try {
      const parsed = parseEnvelope(
        envelope,
        this.deps.identity()?.botUserId ?? "",
      );
      if (!parsed) {
        return;
      }
      if (parsed.type === "action") {
        await this.handleAction(parsed.action);

        return;
      }
      if (!this.firstSighting(parsed.message)) {
        return;
      }
      if (parsed.type === "channel_message") {
        this.deps.onChannelMessage?.({
          channel: parsed.message.channel,
          user: parsed.message.user,
          text: slackTextToPlain(parsed.message.text),
          ts: parsed.message.ts,
          threadTs: parsed.message.threadTs,
        });
        const thread = parsed.message.threadTs
          ? this.deps.threads.get(
              parsed.message.channel,
              parsed.message.threadTs,
            )
          : null;
        if (!thread) {
          return;
        }
        if (!this.isThreadStarter(thread, parsed.message.user)) {
          // Someone else joined in: from now on it's a conversation between
          // people, and Argus answers only when mentioned.
          if (!thread.crowded) {
            this.deps.threads.put(thread.channel, thread.threadTs, {
              crowded: true,
            });
          }

          return;
        }
        if (
          thread.left ||
          thread.crowded ||
          mentionsSomeoneElse(parsed.message.text)
        ) {
          return;
        }
        await this.handleMessage(parsed.message, "thread_reply");

        return;
      }
      const { channel, threadTs } = parsed.message;
      const inOwnThread =
        threadTs !== null && Boolean(this.deps.threads.get(channel, threadTs));
      await this.handleMessage(
        parsed.message,
        parsed.kind === "mention" && inOwnThread ? "thread_reply" : parsed.kind,
      );
    } catch (e) {
      warn(`[slack] handling an event failed: ${String(e)}`);
    }
  }

  /** Who an unmentioned reply must come from: whoever asked first, else the owner. */
  private isThreadStarter(thread: SlackThread, user: string): boolean {
    return (
      user === (thread.startedBy ?? this.deps.config().owner?.user_id ?? null)
    );
  }

  /** Slack sends a mention as both `app_mention` and `message`; once is enough. */
  private firstSighting(message: SlackMessage): boolean {
    const key = `${message.channel}:${message.ts}`;
    if (this.seen.has(key)) {
      return false;
    }
    this.seen.add(key);
    if (this.seen.size > SEEN_LIMIT) {
      this.seen.delete(this.seen.values().next().value as string);
    }

    return true;
  }

  private async reply(
    message: { channel: string; threadTs: string },
    text: string,
  ): Promise<void> {
    try {
      await this.deps.api.postMessage({ ...message, text });
    } catch (e) {
      warn(`[slack] couldn't reply: ${String(e)}`);
    }
  }

  async handleMessage(message: SlackMessage, kind: MessageKind): Promise<void> {
    const root = message.threadTs;
    const joining =
      kind !== "thread_reply" &&
      root !== null &&
      root !== message.ts &&
      !this.deps.threads.get(message.channel, root);
    await this.routeAndSend(message, kind);
    // Argus joined a discussion already under way: only mentions reach it.
    if (joining) {
      const thread = this.deps.threads.get(message.channel, root);
      if (thread && !thread.crowded) {
        this.deps.threads.put(message.channel, root, { crowded: true });
      }
    }
  }

  private async routeAndSend(
    received: SlackMessage,
    kind: MessageKind,
  ): Promise<void> {
    let message = received;
    const root = message.threadTs ?? message.ts;
    const where = { channel: message.channel, threadTs: root };
    const hasImages = message.files.some((f) => IMAGE_TYPES.has(f.mimetype));
    let earlier: ThreadSoFar | null = null;
    const track = (
      outcome: Parameters<
        SlackBotDeps["telemetry"]["messageHandled"]
      >[0]["outcome"],
    ): void => {
      this.deps.telemetry.messageHandled({
        kind,
        outcome,
        has_images: hasImages,
        thread_context: earlier !== null,
      });
      // The agent has the thread up to here; the next message catches up from it.
      if (
        outcome !== "refused" &&
        outcome !== "claimed" &&
        this.deps.threads.get(where.channel, root)
      ) {
        this.deps.threads.put(where.channel, root, { seenUntil: message.ts });
      }
    };

    if (message.isDm && (await this.tryClaim(message, where))) {
      track("claimed");

      return;
    }
    const config = this.deps.config();
    if (!isAllowed(config, message.user)) {
      // Once per thread: a refusal on every reply would be noise.
      const key = `${message.channel}:${root}`;
      if (!this.refused.has(key)) {
        this.refused.add(key);
        if (this.refused.size > SEEN_LIMIT) {
          this.refused.delete(this.refused.values().next().value as string);
        }
        await this.reply(where, config.owner ? REFUSAL : UNCLAIMED);
      }
      track("refused");

      return;
    }

    const botUserId = this.deps.identity()?.botUserId ?? "";
    const thread = this.deps.threads.get(message.channel, root);
    earlier = await mentionContext(this.deps, message, thread);
    if (earlier && earlier.images.length > 0) {
      // The message's own images come first under the per-turn cap.
      message = { ...message, files: [...message.files, ...earlier.images] };
    }
    const typed = slackTextToPlain(
      await withMentionNames(stripBotMention(message.text, botUserId), (id) =>
        this.deps.api.userName(id),
      ),
    );
    if (!typed && message.files.length === 0 && !earlier) {
      await this.reply(
        where,
        "What should I work on? Mention me with a request.",
      );

      return;
    }
    // A bare mention in a discussion asks for help with the discussion.
    const text = typed || "Help with the Slack thread above.";
    const brief = (t: string): string =>
      earlier ? `${earlier.text}\n\n${t}` : t;

    if (!thread?.sessionId && !thread?.teammate && !thread?.pending) {
      if (await this.toTeammate(where, message, text, brief)) {
        track("teammate");

        return;
      }
    }
    const route = routeMessage({
      config,
      channel: message.channel,
      isDm: message.isDm,
      thread,
      projects: this.deps.projects(),
    });
    switch (route.kind) {
      case "continue": {
        const sent = await this.continueThread(
          route.thread,
          message,
          brief(text),
        );
        if (sent) {
          track("continued");

          return;
        }
        // The session was deleted: start over in the same project.
        if (
          route.thread.repoRoot &&
          this.deps.projects().includes(route.thread.repoRoot)
        ) {
          await this.reply(
            where,
            "That session is gone, so I'm starting a new one.",
          );
          await this.start(where, message, brief(text), route.thread.repoRoot);
          track("started");
        }

        return;
      }
      case "awaiting_pick":
        await this.reply(where, "Pick a project above first.");

        return;
      case "start":
        await this.start(where, message, brief(text), route.repoRoot);
        track("started");

        return;
      case "ask":
        if (route.projects.length === 0) {
          await this.reply(
            where,
            "There are no projects in Argus yet. Add one on the Mac first.",
          );

          return;
        }
        this.deps.threads.put(message.channel, root, {
          kind: message.isDm ? "dm" : "channel",
          startedBy: message.user,
          pending: {
            text: brief(text),
            files: message.files,
            userId: message.user,
            ts: message.ts,
          },
        });
        try {
          await postToAsker(
            this.deps,
            where,
            message.user,
            projectPicker(route.projects),
          );
        } catch (e) {
          warn(`[slack] couldn't post the project picker: ${String(e)}`);
        }
        track("asked_project");
    }
  }

  /**
   * A new thread's message for a teammate: the one its leading `@handle`
   * names, else the untagged-messages teammate. False leaves it to routing.
   */
  private async toTeammate(
    where: Where,
    message: SlackMessage,
    text: string,
    brief: (text: string) => string,
  ): Promise<boolean> {
    const mention = teammateMention(text);
    const named = mention
      ? (this.deps.teammateByHandle?.(mention.handle) ?? null)
      : null;
    if (mention && named) {
      await this.startTeammate(
        where,
        message,
        named,
        brief(mention.rest || text),
      );

      return true;
    }
    const config = this.deps.config();
    const unknown = mention && namesHandle(text) ? mention.handle : null;
    const desk =
      config.untagged === "teammate" || unknown
        ? (this.deps.untaggedTeammate?.(config.untaggedTeammateId) ?? null)
        : null;
    if (unknown) {
      const guess = closestTeammate(
        unknown,
        this.deps.teammateDirectory?.() ?? [],
      );
      this.deps.telemetry.unknownHandle({
        suggested: guess !== null,
        answered: desk !== null,
      });
      const answering = desk ? `, so ${desk.name} is answering` : "";
      const hint = guess ? ` Did you mean @${guess.handle}?` : "";
      await this.reply(
        where,
        `No teammate is called @${unknown}${answering}.${hint}`,
      );
    }
    if (!desk) {
      return false;
    }
    const hints = projectHints({
      config,
      channel: message.channel,
      isDm: message.isDm,
      projects: this.deps.projects(),
    });
    await this.startTeammate(
      where,
      message,
      desk,
      brief(hints ? `${text}\n\n${hints}` : text),
    );

    return true;
  }

  /** Argus's own note to the thread's teammate, as a turn posted back to Slack. */
  private async tellTeammate(thread: SlackThread, text: string): Promise<void> {
    const sent = await this.deps
      .continueSession(thread, text, [], "Argus")
      .catch(() => null);
    if (!sent) {
      return;
    }
    const next = this.deps.threads.put(thread.channel, thread.threadTs, {
      agentId: sent.agentId,
    });
    // No Slack message asked, so the thread's first one shows the status.
    await this.bridge.beginTurn(next, thread.threadTs);
  }

  private async tryClaim(
    message: SlackMessage,
    where: { channel: string; threadTs: string },
  ): Promise<boolean> {
    const attempt = claimAttempt(this.deps.config(), message.text);
    if (attempt === "none") {
      return false;
    }
    if (attempt === "wrong") {
      this.claimMisses++;
      if (this.claimMisses >= MAX_CLAIM_ATTEMPTS) {
        this.claimMisses = 0;
        this.deps.updateConfig((c) => ({ ...c, claimCode: newClaimCode() }));
      }
      await this.reply(where, "That code doesn't match the one Argus shows.");

      return true;
    }
    this.claimMisses = 0;
    const name = await this.deps.api.userName(message.user).catch(() => null);
    this.deps.updateConfig((c) => ({
      ...c,
      owner: { user_id: message.user, name },
      claimCode: null,
    }));
    await this.reply(
      where,
      "You're set. Mention me in a channel or message me here, and I'll start an agent on it.",
    );

    return true;
  }

  private async start(
    where: { channel: string; threadTs: string },
    message: {
      isDm: boolean;
      files: SlackFileRef[];
      ts?: string;
      user: string;
    },
    text: string,
    repoRoot: string,
  ): Promise<void> {
    const images = await downloadImages(this.deps.api, message.files);
    const prompt = withFileNotes(text, message.files);
    const thread = this.deps.threads.put(where.channel, where.threadTs, {
      kind: message.isDm ? "dm" : "channel",
      startedBy: message.user,
      repoRoot,
      sessionId: null,
      agentId: null,
      resumeRef: null,
      pending: null,
    });
    await this.bridge.beginTurn(thread, message.ts ?? where.threadTs);
    let started;
    try {
      started = await this.deps.startSession(repoRoot, prompt, images);
    } catch (e) {
      this.deps.threads.put(where.channel, where.threadTs, { repoRoot: null });
      await this.reply(
        where,
        `I couldn't start a session: ${typeof e === "string" ? e : String(e)}`,
      );

      return;
    }
    this.deps.threads.put(where.channel, where.threadTs, {
      sessionId: started.sessionId,
    });
    started.agentReady.then(async (agentId) => {
      if (!agentId) {
        await this.reply(
          where,
          "The session was created, but its agent didn't start. Open it in Argus to see why.",
        ).catch(() => undefined);
      }
    });
  }

  /** A fresh conversation with the teammate, bound to this Slack thread. */
  private async startTeammate(
    where: { channel: string; threadTs: string },
    message: SlackMessage,
    teammate: { id: string; name: string },
    text: string,
  ): Promise<void> {
    let started;
    try {
      started = await this.deps.startTeammate!(teammate.id);
    } catch (e) {
      await this.reply(
        where,
        `${teammate.name} couldn't start: ${typeof e === "string" ? e : String(e)}`,
      );

      return;
    }
    const thread = this.deps.threads.put(where.channel, where.threadTs, {
      kind: message.isDm ? "dm" : "channel",
      startedBy: message.user,
      repoRoot: null,
      sessionId: started.sessionId,
      agentId: started.agentId,
      resumeRef: null,
      pending: null,
      teammate: {
        teammateId: teammate.id,
        threadId: started.threadId,
        name: teammate.name,
      },
    });
    await this.continueThread(thread, message, text);
  }

  private async continueThread(
    thread: SlackThread,
    message: SlackMessage,
    text: string,
  ): Promise<boolean> {
    const images = await downloadImages(this.deps.api, message.files);
    const [author, link] = await Promise.all([
      this.deps.api.userName(message.user).catch(() => null),
      this.deps.api.permalink(message.channel, message.ts).catch(() => null),
    ]);
    const sent = await this.deps.continueSession(
      thread,
      withFileNotes(text, message.files),
      images,
      author ? `${author} (Slack)` : "Slack",
      link,
      message.user === this.deps.config().owner?.user_id,
    );
    if (!sent) {
      this.deps.threads.put(thread.channel, thread.threadTs, {
        sessionId: null,
        agentId: null,
      });

      return false;
    }
    const next = this.deps.threads.put(thread.channel, thread.threadTs, {
      agentId: sent.agentId,
      // The message alone, without the thread context or hints that went with it.
      lastAsk: {
        user: message.user,
        ts: message.ts,
        text: slackTextToPlain(
          stripBotMention(message.text, this.deps.identity()?.botUserId ?? ""),
        ),
      },
    });
    await this.bridge.beginTurn(next, message.ts);

    return true;
  }

  async handleAction(action: SlackAction): Promise<void> {
    const where = {
      channel: action.channel,
      threadTs: action.threadTs ?? action.messageTs,
    };
    if (!isAllowed(this.deps.config(), action.user)) {
      await this.reply(where, REFUSAL);

      return;
    }
    if (isProposalAction(action.actionId)) {
      await this.cards.handleAction(action, where);

      return;
    }
    if (this.followHandoff.isAction(action.actionId)) {
      await this.followHandoff.picked(action, where);

      return;
    }
    if (action.actionId === ACTION_LEAVE_THREAD) {
      await this.buttons.leave(action, where);

      return;
    }
    if (action.actionId === ACTION_DELETE_SESSION) {
      await this.buttons.deleteSession(action, where);

      return;
    }
    if (action.actionId.startsWith(ACTION_PICK_PROJECT)) {
      await this.pickProject(action, where);

      return;
    }
    if (action.actionId === ACTION_RESUME) {
      await this.buttons.resume(action, where);

      return;
    }
    if (action.actionId === ACTION_ALLOW || action.actionId === ACTION_DENY) {
      await this.buttons.answerPermission(
        action,
        where,
        action.actionId === ACTION_ALLOW ? "allow" : "deny",
      );
    }
  }

  private async pickProject(
    action: SlackAction,
    where: { channel: string; threadTs: string },
  ): Promise<void> {
    const thread = this.pendingAsk(action, where);
    if (!thread?.pending) {
      return;
    }
    const at = { channel: thread.channel, threadTs: thread.threadTs };
    const repoRoot = this.deps
      .projects()
      .find((p) => projectToken(p) === action.value);
    if (!repoRoot) {
      await answerClicker(
        this.deps,
        action,
        at,
        "That project isn't in Argus any more. Pick another one.",
      );

      return;
    }
    const pending = thread.pending;
    try {
      await replaceClicked(this.deps, action, pickedProject(repoRoot));
    } catch (e) {
      warn(`[slack] couldn't update the project picker: ${String(e)}`);
    }
    await this.start(
      at,
      {
        isDm: thread.kind === "dm",
        files: pending.files,
        ts: pending.ts,
        user: pending.userId,
      },
      pending.text,
      repoRoot,
    );
  }

  /**
   * The thread waiting on this picker. Slack may leave the thread out of a
   * click on an ephemeral picker: then the clicker's latest ask in the channel.
   */
  private pendingAsk(
    action: SlackAction,
    where: { channel: string; threadTs: string },
  ): SlackThread | null {
    const thread = this.deps.threads.get(where.channel, where.threadTs);
    if (thread?.pending || !action.ephemeral) {
      return thread;
    }

    return (
      this.deps.threads
        .all()
        .filter(
          (t) =>
            t.channel === action.channel && t.pending?.userId === action.user,
        )
        .sort((a, b) => b.updatedAt - a.updatedAt)[0] ?? null
    );
  }

  dispose(): void {
    this.bridge.dispose();
    this.cards.dispose();
  }
}
