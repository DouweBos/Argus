/**
 * An agent's turn, mirrored into its Slack thread: Slack's thread status
 * ("Argus is editing files"), changed as the work moves (throttled, never per
 * tool call), the final reply as mrkdwn carrying the session's links, and
 * permission prompts as Approve / Deny buttons that stay in step with the Mac
 * and the phone. A workspace that refuses thread status gets a status reaction
 * on the asking message, and one without `reactions:write` a status message.
 */

import type { SlackBlock } from "./api";
import type { SessionDeletion } from "./blocks";
import type { SlackBotDeps } from "./deps";
import type { SlackThread } from "./threads";
import { warn } from "@argus/host/logger";
import {
  crashFailure,
  resultFailure,
  type TeammateThreadFailure,
} from "../teammate/failure";
import {
  failureMessage,
  projectName,
  replyMessage,
  statusMessage,
} from "./blocks";
import { markdownToMrkdwn, truncateMrkdwn } from "./mrkdwn";
import { PermissionPosts } from "./permissionPosts";
import {
  ACTIVITY_REACTION,
  ACTIVITY_STATUS,
  type Activity,
  activityForStreamLine,
  FINAL_ACTIVITIES,
  resultOfStreamLine,
} from "./progress";
import { StatusReactions } from "./statusReaction";
import { ThreadStatus } from "./threadStatus";

/** Slack shows up to 40k, but a long wall in a thread helps nobody. */
export const REPLY_LIMIT = 3500;
const STATUS_THROTTLE_MS = 3000;
const AGENT_CHANNEL = /^agent:([a-z-]+):(.+)$/;

interface Turn {
  activity: Activity;
  /** Slack's thread status, a reaction on the asking message, or a status message. */
  mode: "message" | "reaction" | "status";
  /** The message that asked, when the turn knows it. */
  askTs: string | null;
  /** The reaction name or activity last shown. */
  shown: string | null;
  lastUpdate: number;
  timer: ReturnType<typeof setTimeout> | null;
  /** Stops re-sending the thread status. */
  stopRefresh: (() => void) | null;
  result: { text: string; failed: boolean } | null;
}

export class ThreadBridge {
  private turns = new Map<string, Turn>();
  /** Agents whose current turn says nothing in Slack: the front desk after routing a request. */
  private muted = new Set<string>();
  private readonly reactions: StatusReactions;
  private readonly status: ThreadStatus;
  private readonly prompts: PermissionPosts;

  constructor(private readonly deps: SlackBotDeps) {
    this.reactions = new StatusReactions(deps);
    this.status = new ThreadStatus(deps);
    this.prompts = new PermissionPosts(deps, (agentId, waiting) => {
      const turn = waiting ? this.turnFor(agentId) : this.turns.get(agentId);
      if (!turn || (!waiting && turn.activity !== "waiting")) {
        return;
      }
      turn.activity = waiting ? "waiting" : "thinking";
      this.scheduleStatus(agentId);
    });
  }

  private now(): number {
    return this.deps.now?.() ?? Date.now();
  }

  /** Called for every host event; ignores agents no thread owns. */
  handleHostEvent(channel: string, payload: unknown): void {
    if (channel === "agent:started") {
      this.agentStarted(
        payload as {
          agent_id?: string;
          session_id?: string;
          parent_agent_id?: string | null;
        },
      );

      return;
    }
    const match = AGENT_CHANNEL.exec(channel);
    if (!match) {
      return;
    }
    const [, kind, agentId] = match as unknown as [string, string, string];
    const thread = this.deps.threads.byAgent(agentId);
    if (!thread) {
      return;
    }
    switch (kind) {
      case "event":
        this.streamLine(agentId, payload as string);
        break;
      case "status":
        this.statusChanged(thread, agentId, payload as string);
        break;
      case "permission":
        this.prompts
          .requested(
            thread,
            agentId,
            payload as {
              tool_use_id: string;
              tool_name: string;
              tool_input: Record<string, unknown>;
            },
          )
          .catch(() => undefined);
        break;
      case "permission-resolved":
      case "permission-cancel":
        this.prompts
          .resolved(
            agentId,
            payload as { tool_use_id: string; decision?: "allow" | "deny" },
          )
          .catch(() => undefined);
        break;
    }
  }

  /**
   * A new turn starts: "is starting up" under the thread, else 👀 on the
   * message that asked (`askTs`), else a status message at the bottom.
   */
  async beginTurn(thread: SlackThread, askTs: string): Promise<void> {
    if (thread.agentId) {
      this.muted.delete(thread.agentId);
    }
    const mode = await this.showStarting(thread, askTs);
    if (thread.agentId) {
      const turn = this.turnFor(thread.agentId);
      turn.activity = "thinking";
      turn.mode = mode;
      turn.askTs = askTs;
      if (mode !== "message") {
        turn.shown =
          mode === "status"
            ? this.statusText(thread, "starting")
            : ACTIVITY_REACTION.starting;
        turn.lastUpdate = this.now();
        this.scheduleStatus(thread.agentId);
      }
    }
  }

  private async showStarting(
    thread: SlackThread,
    askTs: string,
  ): Promise<Turn["mode"]> {
    if (await this.status.set(thread, this.statusText(thread, "starting"))) {
      return "status";
    }
    if (await this.reactions.show(thread, askTs, ACTIVITY_REACTION.starting)) {
      return "reaction";
    }
    await this.postStatusMessage(thread);

    return "message";
  }

  /** What follows the bot's name; a teammate's thread names who's being asked. */
  private statusText(thread: SlackThread, activity: Activity): string {
    const name = thread.teammate?.name;
    if (name && (activity === "starting" || activity === "thinking")) {
      return `is asking ${name}`;
    }

    return ACTIVITY_STATUS[activity] ?? "";
  }

  private async postStatusMessage(thread: SlackThread): Promise<void> {
    const message = statusMessage({
      activity: thread.agentId ? "thinking" : "starting",
      project: this.projectLabel(thread),
      links: thread.sessionId
        ? this.deps.links(thread.sessionId, thread.agentId)
        : null,
    });
    try {
      const posted = await this.deps.api.postMessage({
        channel: thread.channel,
        threadTs: thread.threadTs,
        ...message,
      });
      this.deps.threads.put(thread.channel, thread.threadTs, {
        statusTs: posted.ts,
      });
    } catch (e) {
      warn(`[slack] couldn't post the status message: ${String(e)}`);
    }
  }

  private projectLabel(thread: SlackThread): string {
    return (
      thread.teammate?.name ??
      (thread.repoRoot ? projectName(thread.repoRoot) : "Argus")
    );
  }

  /** A finished project session's Delete session; a teammate's is not deleted from here. */
  private async deletionFor(
    thread: SlackThread,
  ): Promise<SessionDeletion | null> {
    return !thread.teammate && thread.sessionId && this.deps.sessionDeletion
      ? await this.deps.sessionDeletion(thread.sessionId).catch(() => null)
      : null;
  }

  noteAnswer(
    agentId: string,
    toolUseId: string,
    answer: { user: string; responseUrl: string | null },
  ): void {
    this.prompts.noteAnswer(agentId, toolUseId, answer);
  }

  private agentStarted(info: {
    agent_id?: string;
    session_id?: string;
    parent_agent_id?: string | null;
  }): void {
    if (!info.agent_id || !info.session_id || info.parent_agent_id) {
      return;
    }
    const thread = this.deps.threads.bySession(info.session_id);
    if (!thread || thread.agentId === info.agent_id) {
      return;
    }
    // A resumed or handed-off agent takes the thread over.
    this.deps.threads.put(thread.channel, thread.threadTs, {
      agentId: info.agent_id,
    });
    this.turnFor(info.agent_id).activity = "thinking";
    this.scheduleStatus(info.agent_id);
  }

  private defaultMode(): Turn["mode"] {
    if (this.status.available) {
      return "status";
    }

    return this.reactions.available ? "reaction" : "message";
  }

  private turnFor(agentId: string): Turn {
    let turn = this.turns.get(agentId);
    if (!turn) {
      turn = {
        activity: "starting",
        mode: this.defaultMode(),
        askTs: null,
        shown: null,
        lastUpdate: 0,
        timer: null,
        stopRefresh: null,
        result: null,
      };
      this.turns.set(agentId, turn);
    }

    return turn;
  }

  private streamLine(agentId: string, line: string): void {
    const turn = this.turnFor(agentId);
    const result = resultOfStreamLine(line);
    if (result) {
      turn.result = result;

      return;
    }
    const activity = activityForStreamLine(line);
    if (activity && activity !== turn.activity) {
      turn.activity = activity;
      this.scheduleStatus(agentId);
    }
  }

  private scheduleStatus(agentId: string): void {
    const turn = this.turnFor(agentId);
    if (turn.timer) {
      return;
    }
    const wait = Math.max(0, turn.lastUpdate + STATUS_THROTTLE_MS - this.now());
    turn.timer = setTimeout(() => {
      turn.timer = null;
      this.showStatus(agentId).catch(() => undefined);
    }, wait);
  }

  private async showStatus(agentId: string): Promise<void> {
    const thread = this.deps.threads.byAgent(agentId);
    const turn = this.turns.get(agentId);
    if (!thread?.sessionId || !turn) {
      return;
    }
    if (turn.mode === "status" && (await this.showThreadStatus(thread, turn))) {
      return;
    }
    if (turn.mode === "reaction") {
      const name = ACTIVITY_REACTION[turn.activity];
      if (turn.shown === name) {
        return;
      }
      turn.shown = name;
      turn.lastUpdate = this.now();
      const askTs = turn.askTs ?? thread.reaction?.ts ?? thread.threadTs;
      await this.reactions.show(thread, askTs, name);

      return;
    }
    if (!thread.statusTs || turn.shown === turn.activity) {
      return;
    }
    turn.shown = turn.activity;
    turn.lastUpdate = this.now();
    const finished = FINAL_ACTIVITIES.includes(turn.activity);
    const deletion = finished ? await this.deletionFor(thread) : null;
    try {
      await this.deps.api.updateMessage({
        channel: thread.channel,
        ts: thread.statusTs,
        ...statusMessage({
          activity: turn.activity,
          project: this.projectLabel(thread),
          links: this.deps.links(thread.sessionId, agentId),
          deletion,
        }),
      });
    } catch (e) {
      warn(`[slack] couldn't update the status message: ${String(e)}`);
    }
  }

  /**
   * Waiting on you and a finished turn show nothing: the prompt or reply is
   * the news. False when Slack refused it, and the turn falls back to reactions.
   */
  private async showThreadStatus(
    thread: SlackThread,
    turn: Turn,
  ): Promise<boolean> {
    const text = this.statusText(thread, turn.activity);
    if (turn.shown === text) {
      return true;
    }
    turn.stopRefresh?.();
    turn.stopRefresh = null;
    turn.shown = text;
    turn.lastUpdate = this.now();
    if (!(await this.status.set(thread, text))) {
      turn.mode = this.reactions.available ? "reaction" : "message";
      turn.shown = null;

      return false;
    }
    if (text) {
      turn.stopRefresh = this.status.keepAlive(thread, text);
    }

    return true;
  }

  private statusChanged(
    thread: SlackThread,
    agentId: string,
    status: string,
  ): void {
    if (status === "running") {
      const turn = this.turnFor(agentId);
      if (turn.activity === "starting") {
        turn.activity = "thinking";
        this.scheduleStatus(agentId);
      }

      return;
    }
    if (status === "idle") {
      const turn = this.turns.get(agentId);
      if (turn?.result) {
        this.finish(thread, agentId, turn).catch(() => undefined);
      }

      return;
    }
    if (status === "stopped" || status === "error") {
      const live = this.turns.has(agentId);
      const turn = this.turnFor(agentId);
      // Stopping an idle agent doesn't undo how its last turn ended.
      if (status === "stopped" && !live && turn.mode !== "message") {
        this.turns.delete(agentId);

        return;
      }
      turn.activity = status === "error" ? "failed" : "stopped";
      let posted: Promise<void> = Promise.resolve();
      if (status === "error") {
        posted = this.postFailure(
          thread,
          agentId,
          crashFailure(null, this.now()),
          turn,
        );
      } else if (turn.mode !== "message") {
        // No status message carries the links, so the stop gets a short reply.
        posted = this.postReply(thread, agentId, "Stopped.");
      }
      posted
        .then(() => this.settle(thread, agentId, turn))
        .catch(() => undefined);
    }
  }

  private async finish(
    thread: SlackThread,
    agentId: string,
    turn: Turn,
  ): Promise<void> {
    const result = turn.result!;
    turn.result = null;
    turn.activity = result.failed ? "failed" : "done";
    if (this.muted.delete(agentId)) {
      await this.settle(thread, agentId, turn);

      return;
    }
    if (result.failed) {
      await this.postFailure(
        thread,
        agentId,
        resultFailure(
          result.text,
          this.deps.limitResetAt?.(agentId) ?? null,
          this.now(),
        ),
        turn,
      );
      await this.settle(thread, agentId, turn);

      return;
    }
    if (turn.mode !== "message") {
      await this.postReply(thread, agentId, result.text);
    } else {
      try {
        const posted = await this.deps.api.postMessage({
          channel: thread.channel,
          threadTs: thread.threadTs,
          text: this.replyBody(thread, agentId, result.text),
        });
        this.notePosted(thread, posted, agentId, result.text, undefined);
      } catch (e) {
        warn(`[slack] couldn't post the reply: ${String(e)}`);
      }
    }
    await this.settle(thread, agentId, turn);
  }

  private replyBody(
    thread: SlackThread,
    agentId: string,
    text: string,
  ): string {
    const body = this.replyText(thread, agentId, text);

    // A teammate speaks as itself; the bot posts for every one of them.
    return thread.teammate?.name ? `*${thread.teammate.name}:* ${body}` : body;
  }

  private replyText(
    thread: SlackThread,
    agentId: string,
    text: string,
  ): string {
    const links = thread.sessionId
      ? this.deps.links(thread.sessionId, agentId)
      : null;

    return text.trim()
      ? truncateMrkdwn(markdownToMrkdwn(text), REPLY_LIMIT, links?.app ?? null)
      : "Done.";
  }

  /** A teammate's reply went out: Argus shows it and can edit or delete it, blocks and all. */
  private notePosted(
    thread: SlackThread,
    posted: { channel: string; ts: string },
    agentId: string,
    text: string,
    blocks: SlackBlock[] | undefined,
  ): void {
    if (thread.teammate) {
      this.deps.notePosted?.(thread, {
        ...posted,
        text: this.replyText(thread, agentId, text),
        blocks,
      });
    }
  }

  /** The turn's one message: the answer, its links and Delete session. */
  private async postReply(
    thread: SlackThread,
    agentId: string,
    text: string,
  ): Promise<void> {
    try {
      const message = replyMessage({
        body: this.replyBody(thread, agentId, text),
        project: this.projectLabel(thread),
        links: thread.sessionId
          ? this.deps.links(thread.sessionId, agentId)
          : null,
        deletion: await this.deletionFor(thread),
        leave: thread.kind === "channel",
      });
      const posted = await this.deps.api.postMessage({
        channel: thread.channel,
        threadTs: thread.threadTs,
        ...message,
      });
      this.notePosted(thread, posted, agentId, text, message.blocks);
    } catch (e) {
      warn(`[slack] couldn't post the reply: ${String(e)}`);
    }
  }

  /** Why the turn stopped; a teammate's conversation also gets Resume. */
  private async postFailure(
    thread: SlackThread,
    agentId: string,
    failure: TeammateThreadFailure,
    turn: Turn,
  ): Promise<void> {
    // Without a status message, the failure carries Delete session.
    const deletion =
      turn.mode !== "message" ? await this.deletionFor(thread) : null;
    try {
      await this.deps.api.postMessage({
        channel: thread.channel,
        threadTs: thread.threadTs,
        ...failureMessage({
          failure,
          speaker: thread.teammate?.name ?? null,
          resumable: Boolean(thread.teammate && this.deps.resumeTeammate),
          links: thread.sessionId
            ? this.deps.links(thread.sessionId, agentId)
            : null,
          deletion,
        }),
      });
    } catch (e) {
      warn(`[slack] couldn't post why the turn stopped: ${String(e)}`);
    }
  }

  /** The turn is over: final status now, and remember how to resume. */
  private async settle(
    thread: SlackThread,
    agentId: string,
    turn: Turn,
  ): Promise<void> {
    if (turn.timer) {
      clearTimeout(turn.timer);
      turn.timer = null;
    }
    const resumeRef = this.deps.resumeRef(agentId);
    if (resumeRef) {
      this.deps.threads.put(thread.channel, thread.threadTs, { resumeRef });
    }
    await this.showStatus(agentId);
    turn.stopRefresh?.();
    this.turns.delete(agentId);
  }

  /**
   * The agent's turn ends without a word in the thread, and its status stops
   * now: someone else answers there.
   */
  silence(agentId: string): void {
    this.muted.add(agentId);
    const turn = this.turns.get(agentId);
    if (turn?.timer) {
      clearTimeout(turn.timer);
      turn.timer = null;
    }
    turn?.stopRefresh?.();
    if (turn) {
      turn.stopRefresh = null;
    }
  }

  dispose(): void {
    for (const turn of this.turns.values()) {
      if (turn.timer) {
        clearTimeout(turn.timer);
      }
      turn.stopRefresh?.();
    }
    this.turns.clear();
    this.prompts.dispose();
  }
}
