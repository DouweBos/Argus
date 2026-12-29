/**
 * A chat as a file to take elsewhere: Markdown to read, JSON for tools. Works on
 * the normalized messages, so every runner exports the same way.
 */

import type { SavedConversation, StoredConversation } from "./chatHistory";
import type { ConversationMessage, ToolCallInfo } from "./types";

export type ChatExportFormat = "json" | "markdown";

export interface ChatExportOptions {
  /** The runner's display name; the id is shown when absent. */
  runnerName?: string;
  /** The agent is mid-turn, so the file ends with a note saying so. */
  running?: boolean;
}

export interface ChatExport {
  fileName: string;
  content: string;
}

export function exportChat(
  conversation: SavedConversation,
  format: ChatExportFormat,
  options: ChatExportOptions = {},
): ChatExport {
  const base = exportFileBase(conversation.title);

  return format === "json"
    ? { fileName: `${base}.json`, content: chatToJson(conversation) }
    : {
        fileName: `${base}.md`,
        content: chatToMarkdown(conversation, options),
      };
}

export function chatToJson(conversation: SavedConversation): string {
  const {
    agentdOffset: _offset,
    pinned: _pinned,
    ...rest
  } = conversation as StoredConversation;

  return `${JSON.stringify(rest, null, 2)}\n`;
}

export function chatToMarkdown(
  conversation: SavedConversation,
  options: ChatExportOptions = {},
): string {
  const out: string[] = [`# ${conversation.title || "Chat"}`, ""];
  const meta = [
    conversation.sessionBranch && `Branch \`${conversation.sessionBranch}\``,
    (options.runnerName ?? conversation.runnerId) &&
      `Runner ${options.runnerName ?? conversation.runnerId}`,
    conversation.model && `Model ${conversation.model}`,
    `Started ${formatDate(conversation.createdAt)}`,
    conversation.totalCost !== undefined &&
      `Cost $${conversation.totalCost.toFixed(2)}`,
  ].filter(Boolean);
  out.push(meta.join(" · "), "");

  for (const message of conversation.messages as ConversationMessage[]) {
    const block = renderMessage(message);
    if (block) {
      out.push(block, "");
    }
  }
  if (options.running) {
    out.push("_Still running._", "");
  }

  return `${out.join("\n").trimEnd()}\n`;
}

function renderMessage(m: ConversationMessage): string | null {
  if (m.role === "system") {
    const line = systemLine(m);

    return line ? `_${line}_` : null;
  }
  const lines: string[] = [];
  const text = m.textBlocks.join("\n\n").trim();
  if (m.quote) {
    lines.push(...m.quote.text.split("\n").map((l) => `> ${l}`), "");
  }
  if (m.command) {
    lines.push(
      `\`/${m.command.name}${m.command.args ? ` ${m.command.args}` : ""}\``,
    );
  } else if (text) {
    lines.push(text);
  }
  lines.push(...(m.images ?? []).map(() => "[image]"));
  const calls = m.toolCalls.map(toolLine);
  if (calls.length > 0) {
    if (lines.length > 0) {
      lines.push("");
    }
    lines.push(...calls);
  }
  if (lines.length === 0) {
    return null;
  }
  const who = m.role === "user" ? (m.author ?? "You") : "Agent";

  return [`## ${who}`, "", ...lines].join("\n");
}

function systemLine(m: ConversationMessage): string | null {
  if (m.change) {
    const parts = [
      m.change.runner && `runner ${m.change.runner.to}`,
      m.change.model && `model ${m.change.model.to ?? "default"}`,
      m.change.effort && `effort ${m.change.effort.to ?? "default"}`,
    ].filter(Boolean);

    return `Switched to ${parts.join(", ")}`;
  }
  if (m.handoff) {
    return `Continued from ${m.handoff.fromRunner} on ${m.handoff.toRunner}`;
  }
  if (m.wake) {
    return "The agent picked this up on its own";
  }
  const text = m.textBlocks.join(" ").replace(/\s+/g, " ").trim();

  return text || null;
}

/** One line per call: its name and what it acted on. */
export function toolLine(call: ToolCallInfo): string {
  const target = toolTarget(call.input);
  const failed = call.isError ? " (failed)" : "";

  return `- **${call.name}**${target ? ` ${target}` : ""}${failed}`;
}

function toolTarget(input: Record<string, unknown>): string {
  const str = (key: string): string | null => {
    const v = input[key];

    return typeof v === "string" && v.trim() ? v.trim() : null;
  };
  const code =
    str("command") ??
    str("file_path") ??
    str("notebook_path") ??
    str("path") ??
    str("pattern");
  if (code) {
    return inlineCode(clip(code.split("\n")[0], 120));
  }
  const prose =
    str("description") ?? str("url") ?? str("query") ?? str("prompt");

  return prose ? clip(prose.replace(/\s+/g, " "), 120) : "";
}

function inlineCode(s: string): string {
  return s.includes("`") ? `\`\` ${s} \`\`` : `\`${s}\``;
}

function clip(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function formatDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 16).replace("T", " ");
}

/** The title as a file name every OS accepts. */
export function exportFileBase(title: string): string {
  const cleaned = [...title]
    .map((c) => (c.charCodeAt(0) < 32 || '/\\:*?"<>|'.includes(c) ? "-" : c))
    .join("")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .slice(0, 80)
    .trim();

  return cleaned || "Chat";
}
