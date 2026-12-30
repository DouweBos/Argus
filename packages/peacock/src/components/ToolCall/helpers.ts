import type { BackgroundTaskData } from "../BackgroundTaskStatus/backgroundTask";

export type ToolResultBlockData =
  | {
      type: "image";
      mediaType: string;
      imageId?: string;
      data?: string;
      /** Set when the image is fetched by hash; its size sizes the placeholder. */
      sha256?: string;
      bytes?: number;
      width?: number;
      height?: number;
    }
  | { type: "text"; text: string };

export type ToolCallChildData =
  | { kind: "text"; text: string }
  | { kind: "tool_use"; toolCall: ToolCallData };

export interface ToolCallData {
  id: string;
  name: string;
  input: Record<string, unknown>;
  /** String for plain text results; blocks for rich results (e.g. images). */
  result?: ToolResultBlockData[] | string;
  isError?: boolean;
  pendingPermission?: boolean;
  children?: ToolCallChildData[];
  /** Set when it keeps running past its tool_result (`run_in_background`). */
  background?: BackgroundTaskData;
}

const PATH_SUMMARY_TOOLS = new Set([
  "Read",
  "Edit",
  "MultiEdit",
  "Write",
  "LS",
]);

export function isPathTool(name: string): boolean {
  return PATH_SUMMARY_TOOLS.has(name);
}

/** Asking a teammate (spec/composites/teammate-mentions.md). */
export const ASK_TEAMMATE_TOOL = "mcp__argus__ask_teammate";

/**
 * What a call is called in its card's header: a hand-off goes by the teammate
 * it asked, "Asking @handle…" while it runs and "Asked @handle" once done.
 */
export function toolLabel(
  name: string,
  input: Record<string, unknown>,
  running: boolean,
): string {
  if (name !== ASK_TEAMMATE_TOOL) {
    return name;
  }
  const raw = typeof input.handle === "string" ? input.handle : "";
  const handle = raw.replace(/^[@\s]+|[@\s]+$/g, "");

  return running ? `Asking @${handle}…` : `Asked @${handle}`;
}

/** The `[Conversation with @handle](argus://teammates/…)` line a hand-off's answer ends with. */
const CONVERSATION_LINK =
  /\s*\[[^\]\n]*\]\((argus:\/\/teammates\/[^)\s]+)\)\s*$/;

/**
 * A hand-off's answer and the app path of the teammate conversation it
 * happened in (`/teammates/:id/threads/:threadId`), split off the result's
 * last line. Null for other tools and for results without the link.
 */
export function askTeammateConversation(
  name: string,
  result: ToolCallData["result"],
): { answer: string; path: string } | null {
  if (name !== ASK_TEAMMATE_TOOL) {
    return null;
  }
  const text = safeResultText(result);
  const match = CONVERSATION_LINK.exec(text);
  if (!match) {
    return null;
  }

  return {
    answer: text.slice(0, match.index),
    path: match[1].slice("argus:/".length),
  };
}

/** Short human-readable summary from tool name + input. */
export function toolSummary(
  name: string,
  input: Record<string, unknown>,
): string {
  switch (name) {
    case "Edit":
    case "MultiEdit":
    case "Write":
    case "Read":
      return (input.file_path ?? input.path ?? "") as string;

    case "Bash":
      return ((input.command ?? "") as string).slice(0, 60);

    case "Glob":
    case "Grep":
      return (input.pattern ?? "") as string;

    case "LS":
      return (input.path ?? ".") as string;

    case "Task":
      return ((input.description ?? "") as string).slice(0, 60);

    case "WebSearch":
      return ((input.query ?? "") as string).slice(0, 60);

    case "WebFetch":
      return ((input.url ?? "") as string).slice(0, 60);

    case ASK_TEAMMATE_TOOL:
      return typeof input.message === "string" ? clip(input.message, 80) : "";

    case "Agent": {
      const type = (input.subagent_type ?? "") as string;
      const desc = (input.description ?? "") as string;
      const label = type || "Agent";

      return desc ? `${label}: ${desc.slice(0, 80)}` : label;
    }

    default:
      return "";
  }
}

/** One line of at most `max` characters, then an ellipsis for the rest. */
function clip(text: string, max: number): string {
  const line = text.replace(/\s+/g, " ").trim();

  return line.length > max ? `${line.slice(0, max)}…` : line;
}

/** Coerce a tool result to a renderable string (for previews / clipboard). */
export function safeResultText(result: ToolCallData["result"]): string {
  if (typeof result === "string") {
    return result;
  }
  if (result == null) {
    return "";
  }

  return result
    .map((block) => (block.type === "text" ? block.text : `[${block.type}]`))
    .join("\n");
}
