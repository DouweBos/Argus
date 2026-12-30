import {
  type ChatExport,
  type ChatExportFormat,
  exportChat,
} from "@argus/conversation/chatExport";
import { liveConversation } from "@argus/conversation/live";
import { appState } from "../../state";
import { getRunnerById } from "../llm/registry";
import { capture as telemetryCapture } from "../telemetry/telemetry";
import {
  type SavedConversation,
  loadConversation,
  loadHistoryIndex,
} from "./chatHistory";
import { resolveMessageImages } from "./chatImages";
import { snapshot } from "./conversation/folded";

export interface ChatExportRef {
  /** An open tab: live, or stopped and saved to its project's history. */
  agentId?: string;
  /** A saved chat, or where to look for a stopped agent's. */
  repoRoot?: string;
  historyId?: string;
}

export function exportAgentChat(
  ref: ChatExportRef,
  format: ChatExportFormat,
  via: "ipc" | "remote",
): ChatExport {
  const live = ref.agentId ? snapshot(ref.agentId) : null;
  const found = live ?? savedChat(ref);
  if (!found) {
    throw "Chat not found";
  }
  // The JSON file keeps image data so it reads back in full; Markdown says [image].
  const repoRoot = ref.repoRoot ?? repoRootOfAgent(ref.agentId);
  const conversation =
    format === "json" && repoRoot
      ? {
          ...found,
          messages: found.messages.map((m) =>
            resolveMessageImages(repoRoot, m),
          ),
        }
      : found;
  const running =
    !!live && !!ref.agentId && !!liveConversation(ref.agentId)?.turnOpen;
  const result = exportChat(conversation, format, {
    runnerName: conversation.runnerId
      ? getRunnerById(conversation.runnerId)?.displayName
      : undefined,
    running,
  });
  telemetryCapture("chat_exported", {
    format,
    source: live ? "live" : "history",
    via,
  });

  return result;
}

function savedChat(ref: ChatExportRef): SavedConversation | null {
  const repoRoot = ref.repoRoot ?? repoRootOfAgent(ref.agentId);
  if (!repoRoot) {
    return null;
  }
  const historyId =
    ref.historyId ??
    loadHistoryIndex(repoRoot).find((e) => e.agentId === ref.agentId)?.id;

  return historyId ? loadConversation(repoRoot, historyId) : null;
}

function repoRootOfAgent(agentId: string | undefined): string | null {
  const sessionId = agentId ? appState.agents.get(agentId)?.sessionId : null;

  return sessionId
    ? (appState.sessions.get(sessionId)?.repo_root ?? null)
    : null;
}
