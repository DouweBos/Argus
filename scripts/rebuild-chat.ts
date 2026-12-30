/**
 * Rebuild a saved chat from its Claude Code session log, for a chat whose
 * saves stopped going through. The log is folded with the host's own reducer;
 * by default what the saved chat already has is kept and only what came
 * after it is added (`--replace` rebuilds it from the log alone). Writes the
 * parted layout and keeps the saved chat's id, agent, session, title and cost.
 *
 *   tsx scripts/rebuild-chat.ts --argus-home <dir> --repo <repo root> \
 *     --history-id <id> --log <session.jsonl> [--replace] [--dry-run]
 *
 * Quit Argus first, or stop the chat's agent: a live agent saves its own copy over this.
 */

import type {
  AgentConversation,
  ConversationMessage,
  ImageAttachment,
  LlmStreamEvent,
  ToolCallInfo,
} from "@argus/conversation/types";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { parseArgs } from "node:util";
import { withBackgroundSettled } from "@argus/conversation/background";
import {
  configureChatHistory,
  loadStoredConversation,
  saveConversation,
} from "@argus/conversation/chatHistory";
import {
  emptyConversation,
  reduceEvent,
  withUserMessage,
} from "@argus/conversation/reducer";

interface LogRecord {
  type?: string;
  timestamp?: string;
  isSidechain?: boolean;
  isMeta?: boolean;
  isCompactSummary?: boolean;
  message?: { content?: unknown };
}

interface Block {
  type?: string;
  text?: string;
  source?: ImageAttachment & { type?: string };
}

const { values: args } = parseArgs({
  options: {
    "argus-home": { type: "string" },
    repo: { type: "string" },
    "history-id": { type: "string" },
    log: { type: "string" },
    replace: { type: "boolean", default: false },
    "dry-run": { type: "boolean", default: false },
  },
});

function fail(message: string): never {
  process.stderr.write(`rebuild-chat: ${message}\n`);
  process.exit(1);
}

const argusHome = args["argus-home"] ?? fail("--argus-home is required");
const repoRoot = args.repo ?? fail("--repo is required");
const historyId = args["history-id"] ?? fail("--history-id is required");
const logFile = args.log ?? fail("--log is required");

/** Must match the host's `projectDataDir`. */
async function historyDir(): Promise<string> {
  process.env.ARGUS_HOME = path.resolve(argusHome);
  // Not `sidecarPath`: that also moves stray history out of worktree roots.
  const { CHAT_HISTORY_DIR } =
    await import("@argus/host/services/session/sidecars");
  const { projectDataDir } =
    await import("@argus/host/services/session/metadata");

  return path.join(projectDataDir(repoRoot), CHAT_HISTORY_DIR);
}

/** The reducer stamps messages with `Date.now()`; during a fold that's the record's time. */
function at<T>(timestamp: string | undefined, fn: () => T): T {
  const real = Date.now;
  const ms = timestamp ? Date.parse(timestamp) : NaN;
  if (!Number.isNaN(ms)) {
    Date.now = () => ms;
  }
  try {
    return fn();
  } finally {
    Date.now = real;
  }
}

/** A prompt the user typed, or null for what the CLI writes itself. */
function blocksOf(content: unknown): Block[] {
  if (typeof content === "string") {
    return [{ type: "text", text: content }];
  }

  return Array.isArray(content) ? (content as Block[]) : [];
}

function userPrompt(
  content: unknown,
): { text: string; images: ImageAttachment[] } | null {
  const blocks = blocksOf(content);
  if (blocks.some((b) => b.type === "tool_result")) {
    return null;
  }
  const text = blocks
    .filter((b) => b.type === "text" && typeof b.text === "string")
    .map((b) => b.text as string)
    .filter((t) => !t.startsWith("<system-reminder>"))
    .join("\n\n")
    .trim();
  const images = blocks
    .filter((b) => b.type === "image" && b.source?.type === "base64")
    .map((b) => ({
      data: b.source?.data ?? "",
      media_type: b.source?.media_type ?? "image/png",
    }));
  if (
    (!text && images.length === 0) ||
    text.startsWith("<task-notification>") ||
    text.startsWith("[Request interrupted") ||
    text.startsWith("<command-") ||
    text.startsWith("<local-command-")
  ) {
    return null;
  }

  return { text, images };
}

/** Live, the CLI says a background task settled with a system event; its log has the text it sent the model. */
function taskNotification(content: unknown): LlmStreamEvent | null {
  const text = blocksOf(content)
    .map((b) => (b.type === "text" ? (b.text ?? "") : ""))
    .join("");
  if (!text.startsWith("<task-notification>")) {
    return null;
  }
  const tag = (name: string) =>
    text.match(new RegExp(`<${name}>([^<]*)</${name}>`))?.[1];
  const status = tag("status");

  return {
    type: "system",
    subtype: "task_notification",
    task_id: tag("task-id") ?? "",
    tool_use_id: tag("tool-use-id"),
    // The log says `killed` where the event says `stopped`.
    status: status === "failed" || status === "completed" ? status : "stopped",
  } as LlmStreamEvent;
}

function fold(
  conv: AgentConversation,
  rec: LogRecord,
  parentToolUseId: string | null,
): AgentConversation {
  if (rec.isMeta || rec.isCompactSummary || !rec.message) {
    return conv;
  }
  if (rec.type === "assistant") {
    return at(rec.timestamp, () =>
      reduceEvent(conv, {
        type: "assistant",
        message: rec.message,
        parent_tool_use_id: parentToolUseId,
      } as LlmStreamEvent),
    );
  }
  if (rec.type !== "user") {
    return conv;
  }
  const content = rec.message.content;
  if (
    Array.isArray(content) &&
    content.some((b: Block) => b.type === "tool_result")
  ) {
    return at(rec.timestamp, () =>
      reduceEvent(conv, {
        type: "user",
        message: {
          content: content.filter((b: Block) => b.type === "tool_result"),
        },
        parent_tool_use_id: parentToolUseId,
      } as LlmStreamEvent),
    );
  }
  const settled = parentToolUseId ? null : taskNotification(content);
  if (settled) {
    return at(rec.timestamp, () => reduceEvent(conv, settled));
  }
  const prompt = parentToolUseId ? null : userPrompt(content);

  return prompt
    ? at(rec.timestamp, () =>
        withUserMessage(conv, prompt.text, { images: prompt.images }),
      )
    : conv;
}

async function foldLog(
  file: string,
  conv: AgentConversation,
  parentToolUseId: string | null,
): Promise<AgentConversation> {
  const lines = readline.createInterface({
    input: fs.createReadStream(file),
    crlfDelay: Infinity,
  });
  for await (const line of lines) {
    let rec: LogRecord;
    try {
      rec = JSON.parse(line) as LogRecord;
    } catch {
      continue;
    }
    if (!parentToolUseId && rec.isSidechain) {
      continue;
    }
    conv = fold(conv, rec, parentToolUseId);
  }

  return conv;
}

/** Foreground subagents stream into their Task call live; their logs sit beside the session's. */
async function foldSubagents(
  file: string,
  conv: AgentConversation,
): Promise<AgentConversation> {
  const dir = path.join(file.replace(/\.jsonl$/, ""), "subagents");
  let names: string[];
  try {
    names = fs.readdirSync(dir).filter((n) => n.endsWith(".meta.json"));
  } catch {
    return conv;
  }
  for (const name of names) {
    const meta = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")) as {
      toolUseId?: string;
      requestShape?: string;
    };
    const log = path.join(dir, name.replace(/\.meta\.json$/, ".jsonl"));
    if (
      meta.toolUseId &&
      meta.requestShape !== "background" &&
      fs.existsSync(log)
    ) {
      conv = await foldLog(log, conv, meta.toolUseId);
    }
  }

  return conv;
}

function callIds(m: ConversationMessage): string[] {
  return m.toolCalls.map((tc) => tc.id);
}

function textKey(m: ConversationMessage): string {
  return `${m.role}\u0000${m.textBlocks.join("\u0000")}`;
}

/** Results and task ends that came in after the last save, for calls the save already has. */
function fillResults(
  saved: ConversationMessage[],
  byId: Map<string, ToolCallInfo>,
): number {
  let filled = 0;
  const fill = (tc: ToolCallInfo): ToolCallInfo => {
    const later = byId.get(tc.id);
    const children = tc.children?.map((c) =>
      c.kind === "tool_use" ? { ...c, toolCall: fill(c.toolCall) } : c,
    );
    const background =
      tc.background?.status === "running" &&
      later?.background &&
      later.background.status !== "running"
        ? later.background
        : tc.background;
    if (tc.result === undefined && later?.result !== undefined) {
      filled += 1;

      return {
        ...tc,
        children,
        background,
        result: later.result,
        isError: later.isError,
      };
    }
    if (background !== tc.background) {
      filled += 1;

      return { ...tc, children, background };
    }

    return children ? { ...tc, children } : tc;
  };
  for (let i = 0; i < saved.length; i++) {
    saved[i] = { ...saved[i], toolCalls: saved[i].toolCalls.map(fill) };
  }

  return filled;
}

function indexCalls(
  messages: ConversationMessage[],
): Map<string, ToolCallInfo> {
  const byId = new Map<string, ToolCallInfo>();
  const add = (tc: ToolCallInfo) => {
    byId.set(tc.id, tc);
    for (const c of tc.children ?? []) {
      if (c.kind === "tool_use") {
        add(c.toolCall);
      }
    }
  };
  messages.forEach((m) => m.toolCalls.forEach(add));

  return byId;
}

function range(messages: ConversationMessage[]): string {
  const first = messages[0]?.timestamp;
  const last = messages[messages.length - 1]?.timestamp;

  return first && last
    ? `${new Date(first).toISOString()} → ${new Date(last).toISOString()}`
    : "empty";
}

async function main(): Promise<void> {
  const dir = await historyDir();
  configureChatHistory({ dir: () => dir, enabled: () => true });
  const existing =
    loadStoredConversation(repoRoot, historyId, { images: false }) ??
    fail(`no saved chat ${historyId} in ${dir}`);
  const saved = existing.messages as ConversationMessage[];
  process.stdout.write(`saved: ${saved.length} messages, ${range(saved)}\n`);

  let conv = await foldLog(logFile, emptyConversation(), null);
  conv = await foldSubagents(logFile, conv);
  const fromLog = conv.messages;
  process.stdout.write(`log: ${fromLog.length} messages, ${range(fromLog)}\n`);

  let messages: ConversationMessage[];
  if (args.replace) {
    messages = fromLog;
  } else {
    // Where the save ends in the log: the last folded message sharing a tool call or text with it.
    const ids = new Set(saved.flatMap(callIds));
    const texts = new Set(saved.map(textKey));
    let boundary = 0;
    fromLog.forEach((m, i) => {
      if (
        callIds(m).some((id) => ids.has(id)) ||
        (m.textBlocks.length > 0 && texts.has(textKey(m)))
      ) {
        boundary = i + 1;
      }
    });
    messages = [...saved];
    const filled = fillResults(messages, indexCalls(fromLog));
    const added = fromLog.slice(boundary);
    messages.push(...added);
    process.stdout.write(
      `kept ${saved.length} saved, filled ${filled} late results and task ends, added ${added.length} from the log (after log message ${boundary})\n`,
    );
  }

  // Tasks whose end the log doesn't record are over by now, as when a CLI exits.
  const lastAt = messages[messages.length - 1]?.timestamp ?? Date.now();
  messages = withBackgroundSettled({ ...conv, messages }, lastAt).messages;
  process.stdout.write(
    `rebuilt: ${messages.length} messages, ${range(messages)}\n`,
  );
  if (args["dry-run"]) {
    return;
  }
  saveConversation(repoRoot, {
    ...existing,
    messages,
    messageCount: messages.length,
    endedAt: messages[messages.length - 1]?.timestamp ?? existing.endedAt,
  });
  const back = loadStoredConversation(repoRoot, existing.id, { images: false });
  process.stdout.write(
    `written to ${path.join(dir, existing.id)}: ${back?.messages.length ?? 0} messages read back\n`,
  );
}

main().catch((e: unknown) =>
  fail(String(e instanceof Error ? (e.stack ?? e.message) : e)),
);
