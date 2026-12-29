import type { StoredConversation } from "./chatHistory";
import type { ConversationMessage } from "./types";
import { describe, expect, it } from "vitest";
import {
  chatToJson,
  chatToMarkdown,
  exportChat,
  exportFileBase,
} from "./chatExport";

const at = Date.UTC(2026, 11, 22, 9, 30);

function msg(
  m: Partial<ConversationMessage> & Pick<ConversationMessage, "role">,
): ConversationMessage {
  return {
    id: crypto.randomUUID(),
    textBlocks: [],
    timestamp: at,
    toolCalls: [],
    ...m,
  };
}

function conversation(
  messages: ConversationMessage[],
  extra: Partial<StoredConversation> = {},
): StoredConversation {
  return {
    id: "h1",
    sessionId: "s1",
    title: "Fix the login form",
    sessionBranch: "fix/login",
    sessionDescription: "",
    model: "claude-opus-5-5",
    runnerId: "claude",
    totalCost: 0.4213,
    messageCount: messages.length,
    createdAt: at,
    endedAt: at,
    messages,
    ...extra,
  };
}

const claude = conversation([
  msg({
    role: "user",
    textBlocks: ["The login button does nothing."],
    images: [{ data: "x", mediaType: "image/png" } as never],
  }),
  msg({
    role: "assistant",
    textBlocks: ["Found it:\n\n```ts\nonClick={submit}\n```"],
    toolCalls: [
      {
        id: "t1",
        name: "Read",
        input: { file_path: "src/Login.tsx" },
        result: "file body",
      },
      {
        id: "t2",
        name: "Bash",
        input: { command: "pnpm test\n--watch=false" },
        isError: true,
        result: "1 failed",
      },
      {
        id: "t3",
        name: "Agent",
        input: { description: "Check the API route", prompt: "long prompt" },
      },
    ],
  }),
  msg({
    role: "system",
    textBlocks: [],
    change: { model: { from: null, to: "claude-sonnet-5-5" } },
  }),
  msg({
    role: "user",
    author: "Sam",
    textBlocks: [],
    command: { name: "review", args: "--quick" },
  }),
]);

const acp = conversation(
  [
    msg({ role: "user", textBlocks: ["Rename the helper."] }),
    msg({
      role: "assistant",
      textBlocks: ["Done."],
      toolCalls: [
        { id: "a1", name: "Edit", input: { file_path: "lib/util.ts" } },
        { id: "a2", name: "Grep", input: { pattern: "oldName`s" } },
        { id: "a3", name: "Fetch docs", input: {} },
      ],
    }),
    msg({
      role: "system",
      textBlocks: [],
      handoff: {
        fromAgentId: "a",
        fromRunner: "Claude Code",
        toRunner: "Gemini",
      },
    }),
  ],
  { runnerId: "acp:gemini", model: undefined, totalCost: undefined },
);

describe("chatToMarkdown", () => {
  it("renders a Claude chat with a header, turns and one line per tool call", () => {
    expect(chatToMarkdown(claude, { runnerName: "Claude Code" }))
      .toMatchInlineSnapshot(`
      "# Fix the login form

      Branch \`fix/login\` · Runner Claude Code · Model claude-opus-5-5 · Started 2026-12-22 09:30 · Cost $0.42

      ## You

      The login button does nothing.
      [image]

      ## Agent

      Found it:

      \`\`\`ts
      onClick={submit}
      \`\`\`

      - **Read** \`src/Login.tsx\`
      - **Bash** \`pnpm test\` (failed)
      - **Agent** Check the API route

      _Switched to model claude-sonnet-5-5_

      ## Sam

      \`/review --quick\`
      "
    `);
  });

  it("renders an ACP-runner chat the same way", () => {
    expect(chatToMarkdown(acp, { running: true })).toMatchInlineSnapshot(`
      "# Fix the login form

      Branch \`fix/login\` · Runner acp:gemini · Started 2026-12-22 09:30

      ## You

      Rename the helper.

      ## Agent

      Done.

      - **Edit** \`lib/util.ts\`
      - **Grep** \`\` oldName\`s \`\`
      - **Fetch docs**

      _Continued from Claude Code on Gemini_

      _Still running._
      "
    `);
  });

  it("leaves out tool results", () => {
    expect(chatToMarkdown(claude)).not.toContain("file body");
  });
});

describe("chatToJson", () => {
  it("keeps the saved conversation but drops on-disk fields", () => {
    const parsed = JSON.parse(
      chatToJson({
        ...claude,
        agentdOffset: 42,
        pinned: true,
      } as StoredConversation),
    );
    expect(parsed.agentdOffset).toBeUndefined();
    expect(parsed.pinned).toBeUndefined();
    expect(parsed.messages).toHaveLength(4);
    expect(parsed.title).toBe("Fix the login form");
  });
});

describe("exportChat", () => {
  it("names the file after the title", () => {
    expect(exportChat(claude, "markdown").fileName).toBe(
      "Fix the login form.md",
    );
    expect(exportChat(claude, "json").fileName).toBe("Fix the login form.json");
  });

  it("makes any title a safe file name", () => {
    expect(exportFileBase('a/b: "c"?')).toBe("a-b- -c--");
    expect(exportFileBase("..hidden")).toBe("hidden");
    expect(exportFileBase("  ")).toBe("Chat");
  });
});
