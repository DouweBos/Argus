import type { StoredConversation } from "./chatHistoryTypes";
import type { ConversationMessage, ToolCallInfo } from "./types";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolveImages } from "./chatBlobs";
import {
  configureChatHistory,
  deleteHistoryEntry,
  loadConversation,
  loadStoredConversation,
  saveConversation,
  searchChatHistory,
} from "./chatHistory";
import { readLegacyChat } from "./chatLegacy";
import { readManifest } from "./chatParts";

describe("chat history storage", () => {
  let dir: string;
  const repo = "/repo";

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "argus-chat-store-"));
    configureChatHistory({ dir: () => dir, enabled: () => true });
  });

  afterEach(() => {
    fs.rmSync(dir, { force: true, recursive: true });
  });

  /** Loaded messages carry refs; with their bytes back they match what was saved. */
  function inline(messages: unknown[] | undefined): unknown[] | undefined {
    return messages?.map((m) => resolveImages(dir, m));
  }

  function msg(
    i: number,
    extra: Partial<ConversationMessage> = {},
  ): ConversationMessage {
    return {
      id: `m${i}`,
      role: i === 0 ? "user" : "assistant",
      textBlocks: [`message ${i}`],
      toolCalls: [],
      timestamp: 1_000 + i,
      ...extra,
    };
  }

  function chat(
    messages: ConversationMessage[],
    over: Partial<StoredConversation> = {},
  ): StoredConversation {
    return {
      id: "c1",
      sessionId: "s1",
      agentId: "a1",
      title: "Chat",
      sessionBranch: "main",
      sessionDescription: "",
      messageCount: messages.length,
      createdAt: 1,
      endedAt: 2,
      messages,
      ...over,
    };
  }

  function messagesOf(id: string): ConversationMessage[] {
    return (loadConversation(repo, id)?.messages ??
      []) as ConversationMessage[];
  }

  function partFiles(id = "c1"): string[] {
    return fs
      .readdirSync(path.join(dir, id))
      .filter((f) => f.endsWith(".jsonl"))
      .sort();
  }

  function png(seed: string, bytes = 64): string {
    const out = Buffer.alloc(bytes);
    crypto.createHash("sha256").update(seed).digest().copy(out);

    return out.toString("base64");
  }

  function screenshotCall(id: string, data: string): ToolCallInfo {
    return {
      id,
      name: "screenshot",
      input: {},
      result: [
        {
          type: "image",
          source: { type: "base64", media_type: "image/png", data },
        },
      ],
    };
  }

  describe("chat parts", () => {
    it("splits 600+ messages into a closed part and an open one", () => {
      const messages = Array.from({ length: 650 }, (_, i) => msg(i));
      saveConversation(repo, chat(messages));

      const manifest = readManifest(path.join(dir, "c1"));
      expect(manifest?.parts.map((p) => [p.count, p.closed])).toEqual([
        [500, true],
        [150, false],
      ]);
      expect(loadConversation(repo, "c1")?.messages).toEqual(messages);
    });

    it("rewrites only the open part and the manifest", () => {
      const messages = Array.from({ length: 620 }, (_, i) => msg(i));
      saveConversation(repo, chat(messages));
      const [closed, open] = partFiles();
      const closedFile = path.join(dir, "c1", closed);
      const before = fs.statSync(closedFile);

      saveConversation(repo, chat([...messages, msg(620)]));

      const after = partFiles();
      expect(after[0]).toBe(closed);
      expect(after[1]).not.toBe(open);
      const stat = fs.statSync(closedFile);
      expect(stat.ino).toBe(before.ino);
      expect(stat.mtimeMs).toBe(before.mtimeMs);
      expect(loadConversation(repo, "c1")?.messages).toHaveLength(621);
    });

    it("keeps a message still waiting on a result in the open part", () => {
      // One turn: every message after the prompt is still part of it.
      const messages = Array.from({ length: 620 }, (_, i) => msg(i));
      const waiting: ToolCallInfo = { id: "t", name: "Bash", input: {} };
      messages[10] = msg(10, { toolCalls: [waiting] });
      saveConversation(repo, chat(messages));
      expect(readManifest(path.join(dir, "c1"))?.parts).toHaveLength(1);

      // A subagent child that's still running holds it open too.
      messages[10] = msg(10, {
        toolCalls: [
          {
            ...waiting,
            result: "done",
            children: [
              {
                kind: "tool_use",
                toolCall: { id: "c", name: "Read", input: {} },
              },
            ],
          },
        ],
      });
      saveConversation(repo, chat(messages));
      expect(readManifest(path.join(dir, "c1"))?.parts).toHaveLength(1);

      messages[10] = msg(10, { toolCalls: [{ ...waiting, result: "done" }] });
      saveConversation(repo, chat(messages));
      expect(
        readManifest(path.join(dir, "c1"))?.parts.map((p) => p.closed),
      ).toEqual([true, false]);
    });

    it("never closes the last message, which may still be streaming", () => {
      const messages = Array.from({ length: 500 }, (_, i) => msg(i));
      saveConversation(repo, chat(messages));
      expect(readManifest(path.join(dir, "c1"))?.parts).toEqual([
        expect.objectContaining({ count: 500, closed: false }),
      ]);
    });

    it("writes a closed part again when one of its messages changes after all", () => {
      const messages = Array.from({ length: 620 }, (_, i) => msg(i));
      saveConversation(repo, chat(messages));
      messages[3] = msg(3, { textBlocks: ["edited"] });
      saveConversation(repo, chat(messages));
      expect(messagesOf("c1")[3]?.textBlocks).toEqual(["edited"]);
    });

    it("rewrites from scratch when the chat was replaced", () => {
      saveConversation(
        repo,
        chat(Array.from({ length: 620 }, (_, i) => msg(i))),
      );
      const fresh = Array.from({ length: 3 }, (_, i) =>
        msg(i, { id: `n${i}` }),
      );
      saveConversation(repo, chat(fresh));
      expect(loadConversation(repo, "c1")?.messages).toEqual(fresh);
      expect(partFiles()).toHaveLength(1);
    });

    it("finds text across parts", () => {
      const messages = Array.from({ length: 620 }, (_, i) => msg(i));
      messages[600] = msg(600, { textBlocks: ["the needle"] });
      saveConversation(repo, chat(messages));
      expect(
        searchChatHistory(repo, "needle")[0]?.messageMatches[0]?.messageIndex,
      ).toBe(600);
    });
  });

  describe("image blobs", () => {
    it("stores images once, outside the parts, and loads them as refs", () => {
      const shot = png("shot");
      const attached = png("attached");
      const messages = [
        msg(0, { images: [{ data: attached, media_type: "image/png" }] }),
        msg(1, { toolCalls: [screenshotCall("t1", shot)] }),
        msg(2, {
          toolCalls: [
            {
              id: "task",
              name: "Task",
              input: {},
              result: "ok",
              children: [
                { kind: "tool_use", toolCall: screenshotCall("t2", shot) },
              ],
            },
          ],
        }),
      ];
      saveConversation(repo, chat(messages));

      const blobs = fs.readdirSync(path.join(dir, "blobs"));
      expect(blobs).toHaveLength(2);
      expect(blobs.every((b) => b.endsWith(".png"))).toBe(true);
      const part = fs.readFileSync(
        path.join(dir, "c1", partFiles()[0]),
        "utf8",
      );
      expect(part).not.toContain(shot);
      expect(part).not.toContain(attached);
      const loaded = (loadConversation(repo, "c1")?.messages ??
        []) as ConversationMessage[];
      expect(JSON.stringify(loaded)).not.toContain(shot);
      expect(loaded[0]?.images?.[0]?.ref).toMatchObject({
        sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
        bytes: Buffer.from(attached, "base64").length,
      });
      expect(inline(loaded)).toEqual(messages);
    });

    it("keeps a blob another chat uses, and removes it with the last one", () => {
      const shot = png("shared");
      const own = png("own");
      saveConversation(
        repo,
        chat([msg(0), msg(1, { toolCalls: [screenshotCall("t", shot)] })]),
      );
      saveConversation(
        repo,
        chat(
          [
            msg(0),
            msg(1, { toolCalls: [screenshotCall("t", shot)] }),
            msg(2, { toolCalls: [screenshotCall("u", own)] }),
          ],
          { id: "c2", sessionId: "s2" },
        ),
      );
      expect(fs.readdirSync(path.join(dir, "blobs"))).toHaveLength(2);

      deleteHistoryEntry(repo, "c2");
      expect(fs.readdirSync(path.join(dir, "blobs"))).toHaveLength(1);
      expect(fs.existsSync(path.join(dir, "c2"))).toBe(false);
      const back = inline(messagesOf("c1"))?.[1] as ConversationMessage;
      expect(back.toolCalls[0]?.result).toEqual(
        screenshotCall("t", shot).result,
      );

      deleteHistoryEntry(repo, "c1");
      expect(fs.readdirSync(path.join(dir, "blobs"))).toHaveLength(0);
    });

    it("leaves data that isn't plain base64 where it is", () => {
      const odd = "not base64!";
      const messages = [
        msg(0, { images: [{ data: odd, media_type: "image/png" }] }),
      ];
      saveConversation(repo, chat(messages));
      expect(fs.existsSync(path.join(dir, "blobs"))).toBe(false);
      expect(loadConversation(repo, "c1")?.messages).toEqual(messages);
    });
  });

  function writeLegacy(
    conv: StoredConversation,
    fields: Record<string, unknown> = {},
  ): void {
    const { messages, ...entry } = conv;
    fs.writeFileSync(
      path.join(dir, "index.json"),
      JSON.stringify({
        version: 1,
        entries: [{ ...entry, agentdOffset: undefined }],
      }),
    );
    // Written message by message, the way a chat too big for one string has to be.
    const fd = fs.openSync(path.join(dir, `${conv.id}.json`), "w");
    const head = JSON.stringify({ ...entry, ...fields });
    fs.writeSync(fd, `${head.slice(0, -1)},"messages":[`);
    messages.forEach((m, i) => {
      fs.writeSync(fd, `${i ? "," : ""}${JSON.stringify(m)}`);
    });
    fs.writeSync(fd, `],"tail":{"a":[1,"]}"]}}`);
    fs.closeSync(fd);
  }

  describe("old single-file chats", () => {
    it("are converted on load, and the old file goes once the parts read back", () => {
      const tricky =
        'quotes " and \\ backslashes, braces } ] { [, colons : and 😀';
      const messages = [
        msg(0, { textBlocks: [tricky] }),
        msg(1, { toolCalls: [screenshotCall("t", png("legacy"))] }),
        ...Array.from({ length: 600 }, (_, i) => msg(i + 2)),
      ];
      writeLegacy(chat(messages, { agentdOffset: 42 }));

      const loaded = loadStoredConversation(repo, "c1");
      expect(inline(loaded?.messages)).toEqual(messages);
      expect(loaded?.agentdOffset).toBe(42);
      expect(fs.existsSync(path.join(dir, "c1.json"))).toBe(false);
      expect(readManifest(path.join(dir, "c1"))?.parts).toHaveLength(2);
      expect(fs.readdirSync(path.join(dir, "blobs"))).toHaveLength(1);
    });

    it("are converted on save", () => {
      const messages = [msg(0), msg(1)];
      writeLegacy(chat(messages));
      saveConversation(repo, chat([...messages, msg(2)]));
      expect(fs.existsSync(path.join(dir, "c1.json"))).toBe(false);
      expect(loadConversation(repo, "c1")?.messages).toHaveLength(3);
    });

    it("read across chunk boundaries, strings and escapes included", () => {
      const big = `${"x".repeat(9 * 1024 * 1024)}\\"}]`;
      const messages = [msg(0, { textBlocks: [big] }), msg(1)];
      writeLegacy(chat(messages));
      const seen: unknown[] = [];
      const fields = readLegacyChat(path.join(dir, "c1.json"), (m) =>
        seen.push(m),
      );
      expect(seen).toEqual(messages);
      expect(fields.tail).toEqual({ a: [1, "]}"] });
      expect(fields.title).toBe("Chat");
    });

    it("keep the old file when it can't be read, without throwing", () => {
      fs.writeFileSync(
        path.join(dir, "c1.json"),
        '{"id":"c1","messages":[{"id":',
      );
      expect(loadConversation(repo, "c1")).toBeNull();
      expect(fs.existsSync(path.join(dir, "c1.json"))).toBe(true);
    });
  });

  describe("a chat past JavaScript's string limit", () => {
    // ~540 MB of base64 screenshots: one JSON.stringify of this throws.
    const IMAGES = 24;
    const MESSAGES = 600;
    const IMAGE_BYTES = 675 * 1024;

    function bigChat(): ConversationMessage[] {
      const shots = Array.from({ length: IMAGES }, (_, i) =>
        png(`big-${i}`, IMAGE_BYTES),
      );

      return Array.from({ length: MESSAGES }, (_, i) =>
        msg(i, { toolCalls: [screenshotCall(`t${i}`, shots[i % IMAGES])] }),
      );
    }

    it("saves and loads", { timeout: 300_000 }, () => {
      const messages = bigChat();
      const total = messages.reduce(
        (n, m) => n + JSON.stringify(m.toolCalls).length,
        0,
      );
      expect(total).toBeGreaterThan(512 * 1024 * 1024);

      saveConversation(repo, chat(messages));
      const loaded = loadConversation(repo, "c1");
      expect(loaded?.messages).toHaveLength(MESSAGES);
      expect(inline([loaded?.messages[599]])?.[0]).toEqual(messages[599]);
      // Refs instead of bytes: the whole chat is one small string again.
      expect(JSON.stringify(loaded).length).toBeLessThan(2 * 1024 * 1024);
    });

    it("converts from one old file", { timeout: 300_000 }, () => {
      const messages = bigChat();
      writeLegacy(chat(messages, { agentdOffset: 9 }));
      expect(fs.statSync(path.join(dir, "c1.json")).size).toBeGreaterThan(
        512 * 1024 * 1024,
      );

      const loaded = loadStoredConversation(repo, "c1");
      expect(loaded?.messages).toHaveLength(MESSAGES);
      expect(loaded?.agentdOffset).toBe(9);
      expect(inline([loaded?.messages[123]])?.[0]).toEqual(messages[123]);
      expect(fs.existsSync(path.join(dir, "c1.json"))).toBe(false);
    });
  });
});
