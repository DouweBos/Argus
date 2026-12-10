import type { ConversationMessage } from "@argus/conversation/types";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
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
});
