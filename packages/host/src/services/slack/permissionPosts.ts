/**
 * Permission prompts in a Slack thread: Approve / Deny buttons that stay in
 * step with the Mac and the phone. Sent only to the asker, so a busy agent
 * doesn't fill the thread or anyone's mentions.
 */

import type { SlackBotDeps } from "./deps";
import type { SlackThread } from "./threads";
import { warn } from "@argus/host/logger";
import { permissionActions } from "../notifications/actions";
import { permissionAnswered, permissionPrompt } from "./blocks";
import { memberName } from "./deps";

/** A public prompt has a ts to edit; an ephemeral one only a click's `response_url`. */
type PostedPrompt =
  | { kind: "ephemeral"; toolName: string }
  | { kind: "public"; channel: string; ts: string; toolName: string };

interface SlackAnswer {
  user: string;
  responseUrl: string | null;
}

export class PermissionPosts {
  private prompts = new Map<string, PostedPrompt>();
  /** Answers given from Slack, to update the prompt that was clicked. */
  private answeredBy = new Map<string, SlackAnswer>();

  constructor(
    private readonly deps: SlackBotDeps,
    /** The turn waits on someone while a prompt is open. */
    private readonly onWaiting: (agentId: string, waiting: boolean) => void,
  ) {}

  noteAnswer(agentId: string, toolUseId: string, answer: SlackAnswer): void {
    this.answeredBy.set(`${agentId}:${toolUseId}`, answer);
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
    const where = { channel: thread.channel, threadTs: thread.threadTs };
    const asker = thread.startedBy ?? this.deps.config().owner?.user_id ?? null;
    if (asker) {
      try {
        await this.deps.api.postEphemeral({
          ...where,
          user: asker,
          ...message,
        });
        this.prompts.set(key, {
          kind: "ephemeral",
          toolName: request.tool_name,
        });

        return;
      } catch (e) {
        warn(`[slack] couldn't post the prompt to the asker: ${String(e)}`);
      }
    }
    try {
      const posted = await this.deps.api.postMessage({ ...where, ...message });
      this.prompts.set(key, {
        kind: "public",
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
    const answer = this.answeredBy.get(key) ?? null;
    this.answeredBy.delete(key);
    this.onWaiting(agentId, false);
    const withdrawn = {
      text: `The agent withdrew its request for \`${posted.toolName}\`.`,
      blocks: [],
    };
    try {
      if (posted.kind === "ephemeral") {
        // Answered in Argus, Slack gives no way to reach it; a late click says so.
        if (answer?.responseUrl) {
          await this.deps.api.respond(
            answer.responseUrl,
            payload.decision
              ? permissionAnswered({
                  toolName: posted.toolName,
                  decision: payload.decision,
                  by: { name: null },
                })
              : withdrawn,
          );
        }

        return;
      }
      await this.deps.api.updateMessage({
        channel: posted.channel,
        ts: posted.ts,
        ...(payload.decision
          ? permissionAnswered({
              toolName: posted.toolName,
              decision: payload.decision,
              by: answer
                ? { name: await memberName(this.deps.api, answer.user) }
                : null,
            })
          : withdrawn),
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
