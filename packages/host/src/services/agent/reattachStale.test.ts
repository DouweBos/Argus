import { takeStagedConversation } from "@argus/conversation/live";
import type { ConversationMessage } from "@argus/conversation/types";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CHAT_HISTORY_DIR, sidecarPath } from "../session/sidecars";
import { saveConversation } from "./chatHistory";
import { stageSavedConversation } from "./reattach";

let home: string;
let previousHome: string | undefined;

const prompt: ConversationMessage = {
  id: "u",
  role: "user",
  textBlocks: ["hi"],
  toolCalls: [],
  timestamp: 1,
};

function save(repoRoot: string, agentdOffset?: number, agentId = "a"): void {
  saveConversation(repoRoot, {
    id: "chat",
    sessionId: "claude-1",
    agentId,
    title: "Named",
    sessionBranch: "b",
    sessionDescription: "",
    messageCount: 1,
    createdAt: 1,
    endedAt: 2,
    messages: [prompt],
    agentdOffset,
  });
}

describe("stageSavedConversation", () => {
  beforeEach(() => {
    previousHome = process.env.ARGUS_HOME;
    home = fs.mkdtempSync(path.join(os.tmpdir(), "argus-reattach-"));
    process.env.ARGUS_HOME = home;
  });

  afterEach(() => {
    if (previousHome === undefined) {
      delete process.env.ARGUS_HOME;
    } else {
      process.env.ARGUS_HOME = previousHome;
    }
    fs.rmSync(home, { force: true, recursive: true });
  });

  it("replays everything when nothing was saved", () => {
    expect(
      stageSavedConversation("a", { repoRoot: path.join(home, "r") }),
    ).toBe(0);
  });

  it("replays from where a save of this run left off, even its start", () => {
    const repoRoot = path.join(home, "r");
    save(repoRoot, 0);
    expect(stageSavedConversation("a", { repoRoot })).toBe(0);
    save(repoRoot, 120);
    expect(stageSavedConversation("a", { repoRoot })).toBe(120);
  });

  it("won't replay over a chat a later agent resumed", () => {
    const repoRoot = path.join(home, "r");
    save(repoRoot, 500, "b");
    expect(
      stageSavedConversation("a", { repoRoot, resumeRef: "claude-1" }),
    ).toBeNull();
    expect(
      stageSavedConversation("a", { repoRoot, resumeRef: "claude-2" }),
    ).toBe(0);
  });

  it("won't replay a log the saved chat has moved on from", () => {
    const repoRoot = path.join(home, "r");
    save(repoRoot);
    expect(stageSavedConversation("a", { repoRoot })).toBeNull();
  });

  it("gets the offset and every message back from a chat saved in parts", () => {
    const repoRoot = path.join(home, "r");
    const messages: ConversationMessage[] = Array.from(
      { length: 650 },
      (_, i) => ({
        id: `m${i}`,
        role: i % 2 ? "assistant" : "user",
        textBlocks: [`message ${i}`],
        toolCalls: [],
        timestamp: i,
      }),
    );
    saveConversation(repoRoot, {
      id: "chat",
      sessionId: "claude-1",
      agentId: "a",
      title: "Long",
      sessionBranch: "b",
      sessionDescription: "",
      messageCount: messages.length,
      createdAt: 1,
      endedAt: 2,
      messages,
      agentdOffset: 4096,
    });
    const dir = path.join(sidecarPath(repoRoot, CHAT_HISTORY_DIR), "chat");
    expect(
      fs.readdirSync(dir).filter((f) => f.endsWith(".jsonl")),
    ).toHaveLength(2);

    expect(stageSavedConversation("a", { repoRoot })).toBe(4096);
    const staged = takeStagedConversation("a");
    expect(staged?.messages).toHaveLength(650);
    expect(staged?.messages[649]?.id).toBe("m649");
  });

  it("gets the offset back from a chat saved as one file", () => {
    const repoRoot = path.join(home, "r");
    const historyDir = sidecarPath(repoRoot, CHAT_HISTORY_DIR);
    fs.mkdirSync(historyDir, { recursive: true });
    const entry = {
      id: "old",
      sessionId: "claude-1",
      agentId: "a",
      title: "Old",
      sessionBranch: "b",
      sessionDescription: "",
      messageCount: 1,
      createdAt: 1,
      endedAt: 2,
    };
    fs.writeFileSync(
      path.join(historyDir, "index.json"),
      JSON.stringify({ version: 1, entries: [entry] }),
    );
    fs.writeFileSync(
      path.join(historyDir, "old.json"),
      JSON.stringify({ ...entry, messages: [prompt], agentdOffset: 77 }),
    );

    expect(stageSavedConversation("a", { repoRoot })).toBe(77);
    expect(fs.existsSync(path.join(historyDir, "old.json"))).toBe(false);
    expect(fs.existsSync(path.join(historyDir, "old", "manifest.json"))).toBe(
      true,
    );
  });
});
