/**
 * The few Slack Web API calls Argus makes. Tokens only ever go in the
 * `Authorization` header; errors carry Slack's error code, never the token.
 */

import type { SlackFileRef } from "./threads";
import type { SlackChannel } from "@argus/remote-protocol";

export type FetchLike = typeof fetch;

/** A channel as one workspace's bot lists it. */
export type WorkspaceChannel = Omit<SlackChannel, "team_id" | "workspace">;

export class SlackApiError extends Error {
  constructor(
    readonly method: string,
    readonly code: string,
    /** What Slack found wrong, for `invalid_manifest`. */
    readonly details: string[] = [],
  ) {
    super(`Slack ${method} failed: ${code}`);
  }

  /** The token was revoked or is for the wrong kind of call. */
  get isAuth(): boolean {
    return [
      "invalid_auth",
      "not_authed",
      "account_inactive",
      "token_revoked",
      "token_expired",
      "not_allowed_token_type",
    ].includes(this.code);
  }
}

/** One message of a thread, as `conversations.replies` returns it. */
export interface ThreadReply {
  ts: string;
  user: string | null;
  bot: boolean;
  /** A bot message's display name. */
  username: string | null;
  text: string;
  files: SlackFileRef[];
}

export interface PostedMessage {
  channel: string;
  ts: string;
}

export interface SlackBlock {
  type: string;
  [key: string]: unknown;
}

const API = "https://slack.com/api";

export class SlackApi {
  constructor(
    private readonly token: string,
    private readonly fetchImpl: FetchLike = fetch,
  ) {}

  async call<T extends Record<string, unknown>>(
    method: string,
    body: Record<string, unknown> = {},
  ): Promise<T> {
    const res = await this.fetchImpl(`${API}/${method}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.token}`,
        "Content-Type": "application/json; charset=utf-8",
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      throw new SlackApiError(method, `http_${res.status}`);
    }
    const json = (await res.json()) as T & {
      ok?: boolean;
      error?: string;
      errors?: { message?: string; pointer?: string }[];
    };
    if (!json.ok) {
      throw new SlackApiError(
        method,
        json.error ?? "unknown_error",
        (json.errors ?? []).map((e) =>
          [e.pointer, e.message].filter(Boolean).join(": "),
        ),
      );
    }

    return json;
  }

  async authTest(): Promise<{
    teamId: string;
    team: string;
    userId: string;
    user: string;
  }> {
    const r = await this.call<{
      team_id: string;
      team: string;
      user_id: string;
      user: string;
    }>("auth.test");

    return { teamId: r.team_id, team: r.team, userId: r.user_id, user: r.user };
  }

  /** Needs an app configuration token; creates the app in the token's workspace. */
  async createApp(
    manifest: Record<string, unknown>,
  ): Promise<{ appId: string }> {
    const r = await this.call<{ app_id: string }>("apps.manifest.create", {
      manifest: JSON.stringify(manifest),
    });

    return { appId: r.app_id };
  }

  async postMessage(message: {
    channel: string;
    threadTs?: string;
    text: string;
    blocks?: SlackBlock[];
  }): Promise<PostedMessage> {
    const r = await this.call<{ channel: string; ts: string }>(
      "chat.postMessage",
      {
        channel: message.channel,
        thread_ts: message.threadTs,
        text: message.text,
        blocks: message.blocks,
        unfurl_links: false,
        unfurl_media: false,
      },
    );

    return { channel: r.channel, ts: r.ts };
  }

  /** A message only `user` sees; Slack can't edit it later except through a click's `response_url`. */
  async postEphemeral(message: {
    channel: string;
    user: string;
    threadTs?: string;
    text: string;
    blocks?: SlackBlock[];
  }): Promise<void> {
    await this.call("chat.postEphemeral", {
      channel: message.channel,
      user: message.user,
      thread_ts: message.threadTs,
      text: message.text,
      blocks: message.blocks,
    });
  }

  /** Replaces or removes the clicked message, ephemeral ones included. */
  async respond(
    responseUrl: string,
    body: { delete: true } | { text: string; blocks?: SlackBlock[] },
  ): Promise<void> {
    const res = await this.fetchImpl(responseUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify(
        "delete" in body
          ? { delete_original: true }
          : {
              replace_original: true,
              text: body.text,
              blocks: body.blocks ?? [],
            },
      ),
    });
    if (!res.ok) {
      throw new SlackApiError("response_url", `http_${res.status}`);
    }
  }

  async updateMessage(message: {
    channel: string;
    ts: string;
    text: string;
    blocks?: SlackBlock[];
  }): Promise<void> {
    await this.call("chat.update", {
      channel: message.channel,
      ts: message.ts,
      text: message.text,
      blocks: message.blocks ?? [],
    });
  }

  /**
   * The "is thinking" line under a thread; needs only `chat:write`. Slack clears
   * it when the app replies, after two minutes without one, or on an empty status.
   */
  async setThreadStatus(
    channel: string,
    threadTs: string,
    status: string,
  ): Promise<void> {
    await this.call("assistant.threads.setStatus", {
      channel_id: channel,
      thread_ts: threadTs,
      status,
    });
  }

  /** Needs `reactions:write`; reacting twice with the same emoji is fine. */
  async addReaction(channel: string, ts: string, name: string): Promise<void> {
    try {
      await this.call("reactions.add", { channel, timestamp: ts, name });
    } catch (e) {
      if (!(e instanceof SlackApiError && e.code === "already_reacted")) {
        throw e;
      }
    }
  }

  async removeReaction(
    channel: string,
    ts: string,
    name: string,
  ): Promise<void> {
    try {
      await this.call("reactions.remove", { channel, timestamp: ts, name });
    } catch (e) {
      if (!(e instanceof SlackApiError && e.code === "no_reaction")) {
        throw e;
      }
    }
  }

  async deleteMessage(message: { channel: string; ts: string }): Promise<void> {
    await this.call("chat.delete", {
      channel: message.channel,
      ts: message.ts,
    });
  }

  /** A message's web link; needs no scope beyond reading its channel. Null on failure. */
  async permalink(channel: string, ts: string): Promise<string | null> {
    try {
      const query = new URLSearchParams({ channel, message_ts: ts });
      const res = await this.fetchImpl(
        `${API}/chat.getPermalink?${query.toString()}`,
        { headers: { Authorization: `Bearer ${this.token}` } },
      );
      if (!res.ok) {
        return null;
      }
      const json = (await res.json()) as { ok?: boolean; permalink?: string };

      return json.ok && json.permalink?.startsWith("https://")
        ? json.permalink
        : null;
    } catch {
      return null;
    }
  }

  /**
   * A thread's messages, oldest first, up to `limit`; needs the channel's
   * `*:history` scope. Read methods take a query, not a JSON body.
   */
  async threadReplies(
    channel: string,
    threadTs: string,
    limit = 200,
  ): Promise<ThreadReply[]> {
    const query = new URLSearchParams({
      channel,
      ts: threadTs,
      limit: String(limit),
    });
    const res = await this.fetchImpl(
      `${API}/conversations.replies?${query.toString()}`,
      { headers: { Authorization: `Bearer ${this.token}` } },
    );
    if (!res.ok) {
      throw new SlackApiError("conversations.replies", `http_${res.status}`);
    }
    const json = (await res.json()) as {
      ok?: boolean;
      error?: string;
      messages?: {
        user?: string;
        bot_id?: string;
        username?: string;
        text?: string;
        ts?: string;
        files?: {
          name?: string;
          mimetype?: string;
          url_private_download?: string;
          url_private?: string;
        }[];
      }[];
    };
    if (!json.ok) {
      throw new SlackApiError(
        "conversations.replies",
        json.error ?? "unknown_error",
      );
    }

    return (json.messages ?? []).flatMap((m) =>
      m.ts
        ? [
            {
              ts: m.ts,
              user: m.user ?? null,
              bot: Boolean(m.bot_id),
              username: m.username ?? null,
              text: m.text ?? "",
              files: (m.files ?? []).map((f) => ({
                url: f.url_private_download ?? f.url_private ?? "",
                mimetype: f.mimetype ?? "",
                name: f.name ?? "file",
              })),
            },
          ]
        : [],
    );
  }

  /** A read method by query string, as Slack wants them. */
  private async read<T>(
    method: string,
    params: Record<string, string>,
  ): Promise<T> {
    const query = new URLSearchParams(params);
    const res = await this.fetchImpl(`${API}/${method}?${query.toString()}`, {
      headers: { Authorization: `Bearer ${this.token}` },
    });
    if (!res.ok) {
      throw new SlackApiError(method, `http_${res.status}`);
    }
    const json = (await res.json()) as T & { ok?: boolean; error?: string };
    if (!json.ok) {
      throw new SlackApiError(method, json.error ?? "unknown_error");
    }

    return json;
  }

  /** A channel's name and whether the bot is in it. */
  async channelInfo(
    channel: string,
  ): Promise<{ name: string; isMember: boolean }> {
    const r = await this.read<{
      channel?: { name?: string; is_member?: boolean; is_im?: boolean };
    }>("conversations.info", { channel });

    return {
      name: r.channel?.name ?? channel,
      isMember: r.channel?.is_member ?? false,
    };
  }

  /** Top-level messages after `oldest`, newest first; needs `*:history`. */
  async channelHistory(
    channel: string,
    oldest: string,
    limit = 100,
  ): Promise<
    { ts: string; user: string | null; bot: boolean; text: string }[]
  > {
    const r = await this.read<{
      messages?: {
        ts?: string;
        user?: string;
        bot_id?: string;
        text?: string;
      }[];
    }>("conversations.history", { channel, oldest, limit: String(limit) });

    return (r.messages ?? []).flatMap((m) =>
      m.ts
        ? [
            {
              ts: m.ts,
              user: m.user ?? null,
              bot: Boolean(m.bot_id),
              text: m.text ?? "",
            },
          ]
        : [],
    );
  }

  async userName(userId: string): Promise<string | null> {
    try {
      const r = await this.call<{
        user?: {
          name?: string;
          real_name?: string;
          profile?: { display_name?: string };
        };
      }>("users.info", { user: userId });
      const u = r.user;

      return u?.profile?.display_name || u?.real_name || u?.name || null;
    } catch (e) {
      if (e instanceof SlackApiError && e.code === "user_not_found") {
        throw "Slack has no member with that ID.";
      }

      return null;
    }
  }

  async listChannels(): Promise<WorkspaceChannel[]> {
    const out: WorkspaceChannel[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 10; page++) {
      const r = await this.call<{
        channels: {
          id: string;
          name: string;
          is_private?: boolean;
          is_member?: boolean;
        }[];
        response_metadata?: { next_cursor?: string };
      }>("conversations.list", {
        types: "public_channel,private_channel",
        exclude_archived: true,
        limit: 200,
        cursor,
      });
      for (const c of r.channels) {
        out.push({
          id: c.id,
          name: c.name,
          is_private: c.is_private ?? false,
          is_member: c.is_member ?? false,
        });
      }
      cursor = r.response_metadata?.next_cursor || undefined;
      if (!cursor) {
        break;
      }
    }

    return out.sort((a, b) => a.name.localeCompare(b.name));
  }

  /** A file a message carried; needs the `files:read` scope. */
  async download(url: string, maxBytes: number): Promise<Buffer> {
    if (!/^https:\/\/([a-z0-9-]+\.)*slack(-edge)?\.com\//.test(url)) {
      throw new SlackApiError("files.download", "not_a_slack_url");
    }
    const res = await this.fetchImpl(url, {
      headers: { Authorization: `Bearer ${this.token}` },
    });
    if (!res.ok) {
      throw new SlackApiError("files.download", `http_${res.status}`);
    }
    const size = Number(res.headers.get("content-length") ?? "0");
    if (size > maxBytes) {
      throw new SlackApiError("files.download", "too_large");
    }
    const data = Buffer.from(await res.arrayBuffer());
    if (data.length > maxBytes) {
      throw new SlackApiError("files.download", "too_large");
    }

    return data;
  }

  /** The Socket Mode websocket URL; called with the app-level token. */
  async openConnection(): Promise<string> {
    const r = await this.call<{ url: string }>("apps.connections.open");

    return r.url;
  }
}
