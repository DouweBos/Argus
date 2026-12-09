/**
 * The buttons on a thread's own messages: Resume on a stopped teammate turn,
 * Approve / Deny on a permission prompt, Leave thread on a channel reply, and
 * Delete session once a project session's turn is over. The bot checked the allowlist already.
 */

import type { ThreadBridge } from "./bridge";
import type { SlackAction } from "./events";
import { warn } from "@argus/host/logger";
import {
  leftThreadMessage,
  parseDeleteValue,
  parsePermissionValue,
  parseResumeValue,
  projectName,
  resumedMessage,
  sessionDeletedMessage,
} from "./blocks";
import { memberName, type SlackBotDeps } from "./deps";
import { slackTsNow } from "./threadContext";

interface Where {
  channel: string;
  threadTs: string;
}

export class ThreadButtons {
  constructor(
    private readonly deps: SlackBotDeps,
    private readonly bridge: ThreadBridge,
  ) {}

  private async reply(where: Where, text: string): Promise<void> {
    try {
      await this.deps.api.postMessage({ ...where, text });
    } catch (e) {
      warn(`[slack] couldn't reply: ${String(e)}`);
    }
  }

  /** Resume on a stopped teammate conversation's failure message. */
  async resume(
    action: SlackAction,
    where: { channel: string; threadTs: string },
  ): Promise<void> {
    const thread = this.deps.threads.get(where.channel, where.threadTs);
    if (!thread?.teammate || !this.deps.resumeTeammate) {
      return;
    }
    const author = await this.deps.api.userName(action.user).catch(() => null);
    let resumed;
    try {
      resumed = await this.deps.resumeTeammate(
        thread.teammate.threadId,
        author ? `${author} (Slack)` : "Slack",
      );
    } catch (e) {
      await this.reply(
        where,
        `I couldn't resume it: ${typeof e === "string" ? e : String(e)}`,
      );

      return;
    }
    if (!resumed) {
      await this.reply(
        where,
        "That conversation is gone, so there's nothing to resume.",
      );

      return;
    }
    try {
      await this.deps.api.updateMessage({
        channel: action.channel,
        ts: action.messageTs,
        ...resumedMessage({
          line: parseResumeValue(action.value),
          by: await memberName(this.deps.api, action.user),
        }),
      });
    } catch (e) {
      warn(`[slack] couldn't update the failure message: ${String(e)}`);
    }
    const next = this.deps.threads.put(thread.channel, thread.threadTs, {
      agentId: resumed.agentId,
    });
    // Resume has no asking message; its own failure message wears the status.
    await this.bridge.beginTurn(next, action.messageTs);
  }

  /** Leave thread: replies stop reaching the agent until Argus is mentioned again. */
  async leave(action: SlackAction, where: Where): Promise<void> {
    const thread = this.deps.threads.get(where.channel, where.threadTs);
    if (!thread || thread.left) {
      return;
    }
    this.deps.threads.put(where.channel, where.threadTs, {
      left: { since: slackTsNow(this.deps.now?.() ?? Date.now()) },
    });
    this.deps.telemetry.threadMembership("left");
    try {
      await this.deps.api.updateMessage({
        channel: action.channel,
        ts: action.messageTs,
        ...leftThreadMessage({
          by: await memberName(this.deps.api, action.user),
          message: action.message,
        }),
      });
    } catch (e) {
      warn(`[slack] couldn't update the reply Argus left from: ${String(e)}`);
    }
  }

  /** Delete session on a finished project session's reply or status message. */
  async deleteSession(action: SlackAction, where: Where): Promise<void> {
    const sessionId = parseDeleteValue(action.value);
    const thread = this.deps.threads.get(where.channel, where.threadTs);
    // The button must be this thread's own project session.
    if (!sessionId || thread?.sessionId !== sessionId || thread.teammate) {
      return;
    }
    const deletion = await this.deps.sessionDeletion?.(sessionId);
    if (!deletion || !this.deps.deleteSession) {
      await this.reply(where, "That session is already gone.");

      return;
    }
    const hadWork = deletion.uncommitted > 0 || deletion.unmerged > 0;
    try {
      await this.deps.deleteSession(sessionId);
    } catch (e) {
      this.deps.telemetry.sessionDeleted({ success: false, had_work: hadWork });
      await this.reply(
        where,
        `I couldn't delete it: ${typeof e === "string" ? e : String(e)}`,
      );

      return;
    }
    this.deps.telemetry.sessionDeleted({ success: true, had_work: hadWork });
    try {
      await this.deps.api.updateMessage({
        channel: action.channel,
        ts: action.messageTs,
        ...sessionDeletedMessage({
          project: thread.repoRoot ? projectName(thread.repoRoot) : "Argus",
          by: await memberName(this.deps.api, action.user),
          message: action.message,
        }),
      });
    } catch (e) {
      warn(
        `[slack] couldn't update the deleted session's message: ${String(e)}`,
      );
    }
  }

  async answerPermission(
    action: SlackAction,
    where: { channel: string; threadTs: string },
    decision: "allow" | "deny",
  ): Promise<void> {
    const ref = parsePermissionValue(action.value);
    if (!ref) {
      return;
    }
    // The button must belong to the agent this thread drives. Slack may leave
    // the thread out of a click on an ephemeral prompt, so the channel has to do.
    const thread = this.deps.threads.byAgent(ref.agentId);
    if (
      !thread ||
      thread.channel !== where.channel ||
      (!action.ephemeral && thread.threadTs !== where.threadTs)
    ) {
      return;
    }
    if (!this.deps.pendingPrompt(ref.agentId, ref.toolUseId)) {
      await this.answerClick(
        action,
        where,
        "That request was already answered.",
      );

      return;
    }
    this.bridge.noteAnswer(ref.agentId, ref.toolUseId, {
      user: action.user,
      responseUrl: action.responseUrl ?? null,
    });
    try {
      this.deps.respondToPermission(ref.agentId, ref.toolUseId, decision);
      this.deps.telemetry.permissionAnswered(decision);
    } catch (e) {
      await this.answerClick(
        action,
        where,
        `I couldn't pass that on: ${typeof e === "string" ? e : String(e)}`,
      );
    }
  }

  /** In place of the clicked prompt when it was only the clicker's, else in the thread. */
  private async answerClick(
    action: SlackAction,
    where: Where,
    text: string,
  ): Promise<void> {
    if (action.ephemeral && action.responseUrl) {
      try {
        await this.deps.api.respond(action.responseUrl, { text });
      } catch (e) {
        warn(`[slack] couldn't answer the click: ${String(e)}`);
      }

      return;
    }
    await this.reply(where, text);
  }
}
