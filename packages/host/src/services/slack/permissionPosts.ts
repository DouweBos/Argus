/**
 * Permission prompts in a Slack thread: Approve / Deny buttons that stay in
 * step with the Mac and the phone, and say who answered once resolved.
 */

import type { SlackBotDeps } from "./deps";
import type { SlackThread } from "./threads";
import { warn } from "@argus/host/logger";
import { permissionActions } from "../notifications/actions";
import { permissionAnswered, permissionPrompt } from "./blocks";

interface PostedPrompt {
  channel: string;
  ts: string;
  toolName: string;
}

export class PermissionPosts {
  private prompts = new Map<string, PostedPrompt>();
  /** Answers given from Slack, so the resolved message can say who. */
  private answeredBy = new Map<string, string>();

  constructor(
    private readonly deps: SlackBotDeps,
    /** The turn waits on someone while a prompt is open. */
    private readonly onWaiting: (agentId: string, waiting: boolean) => void,
  ) {}

  noteAnswer(agentId: string, toolUseId: string, userId: string): void {
    this.answeredBy.set(`${agentId}:${toolUseId}`, userId);
  }

  async requested(
    thread: SlackThread,
    agentId: string,
    request: {
      tool_use_id: string;
      tool_name: string;
      tool_input: Record<string, unknown>;
    },
  ): Promise<void> {
    const key = `${agentId}:${request.tool_use_id}`;
    if (this.prompts.has(key)) {
      return;
    }
    const answerable = permissionActions(request.tool_name).length > 0;
    const message = permissionPrompt({
      ref: { agentId, toolUseId: request.tool_use_id },
      toolName: request.tool_name,
      toolInput: request.tool_input ?? {},
      answerable,
      links: thread.sessionId
        ? this.deps.links(thread.sessionId, agentId)
        : null,
    });
    this.onWaiting(agentId, true);
    try {
      const posted = await this.deps.api.postMessage({
        channel: thread.channel,
        threadTs: thread.threadTs,
        ...message,
      });
      this.prompts.set(key, {
        channel: posted.channel,
        ts: posted.ts,
        toolName: request.tool_name,
      });
    } catch (e) {
      warn(`[slack] couldn't post the permission prompt: ${String(e)}`);
    }
  }

  async resolved(
    agentId: string,
    payload: { tool_use_id: string; decision?: "allow" | "deny" },
  ): Promise<void> {
    const key = `${agentId}:${payload.tool_use_id}`;
    const posted = this.prompts.get(key);
    if (!posted) {
      return;
    }
    this.prompts.delete(key);
    const by = this.answeredBy.get(key) ?? null;
    this.answeredBy.delete(key);
    this.onWaiting(agentId, false);
    try {
      await this.deps.api.updateMessage({
        channel: posted.channel,
        ts: posted.ts,
        ...(payload.decision
          ? permissionAnswered({
              toolName: posted.toolName,
              decision: payload.decision,
              by,
            })
          : {
              text: `The agent withdrew its request for \`${posted.toolName}\`.`,
              blocks: [],
            }),
      });
    } catch (e) {
      warn(`[slack] couldn't update the permission prompt: ${String(e)}`);
    }
  }

  dispose(): void {
    this.prompts.clear();
    this.answeredBy.clear();
  }
}
