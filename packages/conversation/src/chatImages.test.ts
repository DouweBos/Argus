import type { StoredConversation } from "./chatHistoryTypes";
import type { RawMessage } from "./transcript";
import type { AgentConversation, ConversationMessage } from "./types";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { describeImages } from "./chatBlobs";
import {
  configureChatHistory,
  loadConversation,
  saveConversation,
} from "./chatHistory";
import {
  CHAT_IMAGE_CHUNK,
  readChatImage,
  resolveMessageImages,
  storeMessageImages,
} from "./chatImages";
import { imageSize } from "./imageSize";
import {
  configureLiveImages,
  liveConversation,
  resetLive,
  seedLive,
  setLive,
} from "./live";
import { emptyConversation } from "./reducer";
import { toRemoteMessage, transcriptPage } from "./transcript";

const repo = "/repo";

/** A PNG header for `width`×`height`, padded to `bytes`, unique per `seed`. */
function png(seed: string, bytes = 256, width = 640, height = 480): Buffer {
  const out = Buffer.alloc(Math.max(bytes, 64));
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(out);
  out.writeUInt32BE(13, 8);
  out.write("IHDR", 12, "ascii");
  out.writeUInt32BE(width, 16);
  out.writeUInt32BE(height, 20);
  crypto.createHash("sha256").update(seed).digest().copy(out, 32);

  return out;
}

function sha(bytes: Buffer): string {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

function shotMessage(i: number, data: string): ConversationMessage {
  return {
    id: `m${i}`,
    role: "assistant",
    textBlocks: [`step ${i}`],
    timestamp: 1_000 + i,
    toolCalls: [
      {
        id: `t${i}`,
        name: "screenshot",
        input: {},
        result: [
          {
            type: "image",
            source: { type: "base64", media_type: "image/png", data },
          },
        ],
      },
    ],
  };
}

describe("chat images", () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "argus-chat-images-"));
    configureChatHistory({ dir: () => dir, enabled: () => true });
  });

  afterEach(() => {
    configureLiveImages(null);
    resetLive();
    fs.rmSync(dir, { force: true, recursive: true });
  });

  it("stores an image once and keeps a ref that round-trips to the same bytes", () => {
    const bytes = png("one", 1000, 1280, 720);
    const data = bytes.toString("base64");
    const message: ConversationMessage = {
      ...shotMessage(0, data),
      images: [{ data, media_type: "image/png" }],
    };

    const stored = storeMessageImages(repo, message);
    expect(JSON.stringify(stored)).not.toContain(data);
    const ref = stored.images?.[0]?.ref;
    expect(ref).toEqual({
      sha256: sha(bytes),
      bytes: 1000,
      width: 1280,
      height: 720,
    });
    const result = stored.toolCalls[0]?.result;
    expect(Array.isArray(result) && result[0]).toMatchObject({
      source: { ref: { sha256: sha(bytes) } },
    });
    expect(fs.readdirSync(path.join(dir, "blobs"))).toEqual([
      `${sha(bytes)}.png`,
    ]);

    expect(resolveMessageImages(repo, stored)).toEqual(message);
    const chunk = readChatImage(repo, sha(bytes));
    expect(chunk).toEqual({
      data,
      media_type: "image/png",
      bytes: 1000,
      offset: 0,
    });
  });

  it("serves a big image in pieces", { timeout: 60_000 }, () => {
    const bytes = png("big", CHAT_IMAGE_CHUNK + 1234);
    storeMessageImages(repo, shotMessage(0, bytes.toString("base64")));

    const first = readChatImage(repo, sha(bytes));
    expect(first?.bytes).toBe(bytes.length);
    const head = Buffer.from(first!.data, "base64");
    expect(head).toHaveLength(CHAT_IMAGE_CHUNK);
    const rest = readChatImage(repo, sha(bytes), head.length);
    expect(rest?.offset).toBe(CHAT_IMAGE_CHUNK);
    expect(Buffer.concat([head, Buffer.from(rest!.data, "base64")])).toEqual(
      bytes,
    );
  });

  it("refuses a malformed sha256 and one the store doesn't hold", () => {
    storeMessageImages(repo, shotMessage(0, png("x").toString("base64")));
    fs.writeFileSync(path.join(dir, "secret.png"), "nope");
    for (const bad of [
      "",
      "../secret",
      "../../etc/passwd",
      "ABCDEF".padEnd(64, "0"),
      "a".repeat(63),
      `${"a".repeat(64)}/..`,
    ]) {
      expect(readChatImage(repo, bad)).toBeNull();
    }
    expect(readChatImage(repo, "0".repeat(64))).toBeNull();
  });

  it("keeps images inline while chat history is off", () => {
    configureChatHistory({ dir: () => dir, enabled: () => false });
    const message = shotMessage(0, png("off").toString("base64"));
    expect(storeMessageImages(repo, message)).toBe(message);
    expect(fs.existsSync(path.join(dir, "blobs"))).toBe(false);
  });

  it("reads sizes from PNG, GIF, JPEG and WebP headers", () => {
    expect(imageSize(png("s", 64, 3, 2))).toEqual({ width: 3, height: 2 });
    const gif = Buffer.alloc(16);
    gif.write("GIF89a", 0, "ascii");
    gif.writeUInt16LE(7, 6);
    gif.writeUInt16LE(5, 8);
    expect(imageSize(gif)).toEqual({ width: 7, height: 5 });
    const jpeg = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11,
      0x08, 0x00, 0x20, 0x00, 0x40, 0x03, 0, 0, 0, 0, 0, 0,
    ]);
    expect(imageSize(jpeg)).toEqual({ width: 64, height: 32 });
    const webp = Buffer.alloc(32);
    webp.write("RIFF", 0, "ascii");
    webp.write("WEBPVP8X", 8, "ascii");
    webp.writeUIntLE(99, 24, 3);
    webp.writeUIntLE(49, 27, 3);
    expect(imageSize(webp)).toEqual({ width: 100, height: 50 });
    expect(imageSize(Buffer.from("not an image"))).toBeNull();
  });

  it("sends sha256 refs only to clients that declared them", () => {
    const bytes = png("wire", 300, 10, 20);
    const stored = storeMessageImages(repo, {
      ...shotMessage(0, bytes.toString("base64")),
      images: [{ data: bytes.toString("base64"), media_type: "image/png" }],
    });

    const old = toRemoteMessage(stored);
    expect(old.images).toEqual([
      { image_id: "m0:msg:0", media_type: "image/png" },
    ]);
    expect(old.tool_calls[0]?.result_blocks).toEqual([
      { type: "image", image_id: "m0:t0:0", media_type: "image/png" },
    ]);

    const current = toRemoteMessage(stored, true);
    const ref = { sha256: sha(bytes), bytes: 300, width: 10, height: 20 };
    expect(current.images).toEqual([
      { image_id: "m0:msg:0", media_type: "image/png", ...ref },
    ]);
    expect(current.tool_calls[0]?.result_blocks).toEqual([
      { type: "image", image_id: "m0:t0:0", media_type: "image/png", ...ref },
    ]);
  });

  it("describes images to a text reader without their bytes", () => {
    const data = png("mcp").toString("base64");
    const stored = storeMessageImages(repo, shotMessage(0, data));
    const text = JSON.stringify(describeImages(stored));
    expect(text).toContain('"image":"stored"');
    expect(text).toContain(sha(png("mcp")));
    expect(text).not.toContain(data);
    expect(JSON.stringify(describeImages(shotMessage(1, data)))).not.toContain(
      data,
    );
  });

  it(
    "opens a 600 MB chat built live without any string near the limit",
    { timeout: 600_000 },
    () => {
      configureLiveImages((_agentId, message) =>
        storeMessageImages(repo, message),
      );
      const IMAGES = 600;
      // Repeated screenshots, as in a real chat: 600 MB through the host, 24 MB on disk.
      const DISTINCT = 24;
      const IMAGE_BYTES = 1024 * 1024;
      const shots = Array.from({ length: DISTINCT }, (_, i) =>
        png(`shot-${i}`, IMAGE_BYTES).toString("base64"),
      );
      seedLive("a1", emptyConversation());
      let conv: AgentConversation = {
        ...liveConversation("a1")!,
        sessionId: "s1",
      };
      let base64Total = 0;
      for (let i = 0; i < IMAGES; i++) {
        const data = shots[i % DISTINCT];
        base64Total += data.length;
        conv = { ...conv, messages: [...conv.messages, shotMessage(i, data)] };
        setLive("a1", conv);
        // The host folds onto what it holds: refs, not the base64 it was given.
        conv = liveConversation("a1")!;
      }
      expect(base64Total).toBeGreaterThan(800 * 1024 * 1024);
      const held = JSON.stringify(liveConversation("a1"));
      expect(held.length).toBeLessThan(1024 * 1024);
      expect(fs.readdirSync(path.join(dir, "blobs"))).toHaveLength(DISTINCT);

      saveConversation(repo, {
        ...conv,
        id: "c1",
        agentId: "a1",
        title: "Big",
        sessionBranch: "main",
        sessionDescription: "",
        messageCount: conv.messages.length,
        createdAt: 1,
        endedAt: 2,
      } as StoredConversation);
      const loaded = loadConversation(repo, "c1");
      expect(loaded?.messages).toHaveLength(IMAGES);
      const whole = JSON.stringify(loaded);
      expect(whole.length).toBeLessThan(1024 * 1024);

      const page = transcriptPage(
        { messages: loaded!.messages as RawMessage[] },
        { limit: 500 },
        { settled: true, refs: true },
      );
      expect(page.total).toBe(IMAGES);
      const block = page.messages.at(-1)?.tool_calls[0]?.result_blocks[0];
      const last = png(`shot-${(IMAGES - 1) % DISTINCT}`, IMAGE_BYTES);
      expect(block).toMatchObject({ sha256: sha(last), bytes: IMAGE_BYTES });
      const chunk = readChatImage(repo, sha(last));
      expect(chunk?.bytes).toBe(IMAGE_BYTES);
      expect(Buffer.from(chunk!.data, "base64")).toEqual(last);
    },
  );
});
