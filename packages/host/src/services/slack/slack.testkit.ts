/**
 * A fake Slack and a fake host for the bot's tests. Nothing here talks to
 * Slack: every Web API call is recorded on `calls`.
 */

import type { SlackBlock, ThreadReply } from "./api";
import type { SlackBotDeps } from "./deps";
import type { SlackConfig, SlackIdentity } from "./store";
import type { SlackFileRef } from "./threads";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SlackThreadStore } from "./threads";

export interface Posted {
  kind: "delete" | "ephemeral" | "post" | "update";
  channel: string;
  /** Who an ephemeral message is for. */
  user?: string;
  threadTs?: string;
  ts: string;
  text: string;
  blocks?: SlackBlock[];
}

export interface Reaction {
  kind: "add" | "remove";
  channel: string;
  ts: string;
  name: string;
}

export const BOT_USER = "UBOT";
export const OWNER = "UOWNER";
export const STRANGER = "USTRANGER";

export function tempFile(name: string): string {
  return path.join(
    fs.mkdtempSync(path.join(os.tmpdir(), "argus-slack-")),
    name,
  );
}

/** `vi.fn`, passed in: this kit isn't a test file, so it can't import vitest. */
type Spy = <T extends (...args: never[]) => unknown>(impl?: T) => T;

export function fakeSlack(spy: Spy, overrides: Partial<SlackConfig> = {}) {
  const calls: Posted[] = [];
  /** What went to a click's `response_url`. */
  const responses: (
    | { url: string; delete: true }
    | { url: string; text: string; blocks?: SlackBlock[] }
  )[] = [];
  const reactions: Reaction[] = [];
  let reactionError: Error | null = null;
  /** Each status set, with how many calls had happened by then. */
  const statuses: {
    channel: string;
    threadTs: string;
    status: string;
    at: number;
  }[] = [];
  let threadStatusError: Error | null = null;
  /** What `conversations.replies` returns, by thread. */
  const history = new Map<string, ThreadReply[]>();
  const statusNow = (threadTs: string): string => {
    const last = statuses.filter((x) => x.threadTs === threadTs).at(-1);
    const replied = calls
      .slice(last?.at ?? 0)
      .some((c) => c.kind === "post" && c.threadTs === threadTs);

    return last && !replied ? last.status : "";
  };
  const warnings: (string | null)[] = [];
  let seq = 0;
  let config: SlackConfig = {
    defaultProject: null,
    mappings: [],
    allowedUsers: [],
    owner: { user_id: OWNER, name: "Owner" },
    claimCode: null,
    untagged: "session",
    untaggedTeammateId: null,
    ...overrides,
  };
  const identity: SlackIdentity = {
    teamId: "T1",
    workspace: "Acme",
    botUserId: BOT_USER,
    botName: "argus",
  };
  const threads = new SlackThreadStore(() => file);
  const file = tempFile("threads.json");
  let nextSession = 0;
  const started: { repoRoot: string; prompt: string; images: number }[] = [];
  const continued: {
    text: string;
    author: string | null;
    images: number;
    authorUrl?: string | null;
  }[] = [];
  /** Who each message went to, and whether it carried the owner's authority. */
  const sentTo: { teammate: string | null; fromOwner: boolean }[] = [];
  const pending = new Map<
    string,
    { toolName: string; toolInput: Record<string, unknown> }
  >();

  const deps: SlackBotDeps = {
    api: {
      postMessage: spy(async (m) => {
        const ts = `9.${++seq}`;
        calls.push({
          kind: "post",
          channel: m.channel,
          threadTs: m.threadTs,
          ts,
          text: m.text,
          blocks: m.blocks,
        });

        return { channel: m.channel, ts };
      }),
      postEphemeral: spy(async (m) => {
        calls.push({
          kind: "ephemeral",
          channel: m.channel,
          user: m.user,
          threadTs: m.threadTs,
          ts: "",
          text: m.text,
          blocks: m.blocks,
        });
      }),
      respond: spy(async (url: string, body) => {
        responses.push({ url, ...body });
      }),
      updateMessage: spy(async (m) => {
        calls.push({
          kind: "update",
          channel: m.channel,
          ts: m.ts,
          text: m.text,
          blocks: m.blocks,
        });
      }),
      addReaction: spy(async (channel: string, ts: string, name: string) => {
        if (reactionError) {
          throw reactionError;
        }
        reactions.push({ kind: "add", channel, ts, name });
      }),
      setThreadStatus: spy(
        async (channel: string, threadTs: string, status: string) => {
          if (threadStatusError) {
            throw threadStatusError;
          }
          statuses.push({ channel, threadTs, status, at: calls.length });
        },
      ),
      threadReplies: spy(
        async (_channel: string, threadTs: string) =>
          history.get(threadTs) ?? [],
      ),
      removeReaction: spy(async (channel: string, ts: string, name: string) => {
        reactions.push({ kind: "remove", channel, ts, name });
      }),
      deleteMessage: spy(async (m: { channel: string; ts: string }) => {
        calls.push({ kind: "delete", channel: m.channel, ts: m.ts, text: "" });
      }),
      download: spy(async () => Buffer.from("png-bytes")),
      permalink: spy(
        async (channel: string, ts: string) =>
          `https://acme.slack.com/archives/${channel}/p${ts.replace(".", "")}`,
      ),
      userName: spy(async (id: string) => (id === OWNER ? "Owner" : "Someone")),
    },
    threads,
    config: () => config,
    updateConfig: (fn) => {
      config = fn(config);

      return config;
    },
    identity: () => identity,
    projects: () => ["/work/web", "/work/ios"],
    startSession: spy(async (repoRoot: string, prompt: string, images) => {
      started.push({ repoRoot, prompt, images: images.length });

      return {
        sessionId: `s${++nextSession}`,
        agentReady: Promise.resolve(`a${nextSession}`),
      };
    }),
    continueSession: spy(
      async (thread, text, images, author, authorUrl, fromOwner) => {
        continued.push({ text, author, images: images.length, authorUrl });
        sentTo.push({
          teammate: thread.teammate?.teammateId ?? null,
          fromOwner: fromOwner === true,
        });

        return thread.agentId
          ? { agentId: thread.agentId }
          : { agentId: "a-resumed" };
      },
    ),
    pendingPrompt: (agentId, toolUseId) =>
      pending.get(`${agentId}:${toolUseId}`) ?? null,
    respondToPermission: spy((agentId: string, toolUseId: string) => {
      pending.delete(`${agentId}:${toolUseId}`);
    }),
    resumeRef: () => "conv-1",
    links: (sessionId, agentId) => ({
      app: `argus://sessions/${sessionId}/agents/${agentId ?? ""}`,
      web: null,
    }),
    telemetry: {
      messageHandled: spy<SlackBotDeps["telemetry"]["messageHandled"]>(),
      permissionAnswered:
        spy<SlackBotDeps["telemetry"]["permissionAnswered"]>(),
      proposalCard: spy<SlackBotDeps["telemetry"]["proposalCard"]>(),
      sessionReported: spy<SlackBotDeps["telemetry"]["sessionReported"]>(),
      unknownHandle: spy<SlackBotDeps["telemetry"]["unknownHandle"]>(),
      sessionDeleted: spy<SlackBotDeps["telemetry"]["sessionDeleted"]>(),
      statusFallback: spy<SlackBotDeps["telemetry"]["statusFallback"]>(),
      threadMembership: spy<SlackBotDeps["telemetry"]["threadMembership"]>(),
      followRouted: spy<SlackBotDeps["telemetry"]["followRouted"]>(),
    },
    onChannelMessage: spy<NonNullable<SlackBotDeps["onChannelMessage"]>>(),
    setWarning: (warning) => {
      warnings.push(warning);
    },
  };

  return {
    deps,
    calls,
    reactions,
    warnings,
    /** The current status reaction on each message, after every add and remove. */
    reactionsOn: (ts: string) => {
      const on = new Set<string>();
      for (const r of reactions.filter((x) => x.ts === ts)) {
        if (r.kind === "add") {
          on.add(r.name);
        } else {
          on.delete(r.name);
        }
      }

      return [...on];
    },
    statuses,
    /** Set a thread's earlier messages: `[ts, user, text, files?]`. */
    setHistory: (
      threadTs: string,
      messages: [string, string, string, SlackFileRef[]?][],
    ) => {
      history.set(
        threadTs,
        messages.map(([ts, user, text, files]) => ({
          ts,
          user,
          bot: false,
          username: null,
          text,
          files: files ?? [],
        })),
      );
    },
    /** The thread's status as Slack shows it now: cleared by any reply in it. */
    statusOn: (threadTs: string) => statusNow(threadTs),
    /** Make every `assistant.threads.setStatus` fail, e.g. with `method_deprecated`. */
    failThreadStatus: (error: Error | null) => {
      threadStatusError = error;
    },
    /** Make every `reactions.add` fail, e.g. with `missing_scope`. */
    failReactions: (error: Error | null) => {
      reactionError = error;
    },
    started,
    continued,
    sentTo,
    pending,
    threads,
    config: () => config,
    posts: () => calls.filter((c) => c.kind === "post"),
    updates: () => calls.filter((c) => c.kind === "update"),
    deletes: () => calls.filter((c) => c.kind === "delete"),
    ephemerals: () => calls.filter((c) => c.kind === "ephemeral"),
    responses,
  };
}

export function mention(
  text: string,
  opts: {
    user?: string;
    channel?: string;
    ts?: string;
    thread_ts?: string;
    files?: unknown[];
  } = {},
) {
  return {
    type: "events_api",
    envelope_id: "e1",
    payload: {
      event: {
        type: "app_mention",
        user: opts.user ?? OWNER,
        text: `<@${BOT_USER}> ${text}`,
        ts: opts.ts ?? "1.1",
        thread_ts: opts.thread_ts,
        channel: opts.channel ?? "CWEB",
        files: opts.files,
      },
    },
  };
}

export function dm(
  text: string,
  opts: { user?: string; ts?: string; thread_ts?: string } = {},
) {
  return {
    type: "events_api",
    envelope_id: "e2",
    payload: {
      event: {
        type: "message",
        channel_type: "im",
        user: opts.user ?? OWNER,
        text,
        ts: opts.ts ?? "2.1",
        thread_ts: opts.thread_ts,
        channel: "DOWNER",
      },
    },
  };
}

export function channelMessage(
  text: string,
  opts: {
    user?: string;
    channel?: string;
    ts?: string;
    thread_ts?: string;
  } = {},
) {
  return {
    type: "events_api",
    envelope_id: "e3",
    payload: {
      event: {
        type: "message",
        channel_type: "channel",
        user: opts.user ?? OWNER,
        text,
        ts: opts.ts ?? "3.1",
        thread_ts: opts.thread_ts,
        channel: opts.channel ?? "CWEB",
      },
    },
  };
}

export function click(opts: {
  actionId: string;
  value: string;
  user?: string;
  channel?: string;
  messageTs: string;
  threadTs: string;
  /** The clicked message's content, as Slack sends it back. */
  message?: { text: string; blocks?: SlackBlock[] };
  /** A click on a message only the clicker sees: no `message`, a `response_url`. */
  ephemeral?: boolean;
}) {
  if (opts.ephemeral) {
    return {
      type: "interactive",
      envelope_id: "e4",
      payload: {
        type: "block_actions",
        user: { id: opts.user ?? OWNER },
        channel: { id: opts.channel ?? "CWEB" },
        container: { message_ts: opts.messageTs, is_ephemeral: true },
        response_url: "https://hooks.slack.test/respond",
        actions: [{ action_id: opts.actionId, value: opts.value }],
      },
    };
  }

  return {
    type: "interactive",
    envelope_id: "e4",
    payload: {
      type: "block_actions",
      user: { id: opts.user ?? OWNER },
      channel: { id: opts.channel ?? "CWEB" },
      message: {
        ts: opts.messageTs,
        thread_ts: opts.threadTs,
        text: opts.message?.text,
        blocks: opts.message?.blocks,
      },
      actions: [{ action_id: opts.actionId, value: opts.value }],
    },
  };
}
