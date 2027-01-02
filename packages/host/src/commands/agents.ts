import {
  handoffAgentToAccount,
  limitHandoffAccounts,
  dismissLimitResume,
  limitResumeAt,
} from "@argus/claude-accounts";
import { isLive, livePage, readConversation } from "@argus/conversation/live";
import {
  checkClaudeCli,
  interruptAgent,
  launchAgent,
  listAgents,
  respondToPermission,
  restoreAgentAtTurn,
  sendAgentMessage,
  setAgentEffort,
  setAgentModel,
  setAgentPermissionMode,
  stopAgent,
} from "../services/agent/agentService";
import { getLineAttribution } from "../services/agent/attribution/attribution";
import { exportAgentChat } from "../services/agent/chatExport";
import {
  deleteHistoryEntry,
  loadConversation,
  loadHistoryIndex,
  saveConversation,
  searchChatHistory,
} from "../services/agent/chatHistory";
import {
  agentRepoRoot,
  chatImage,
  resolveMessageImages,
} from "../services/agent/chatImages";
import {
  createCheckpoint,
  deleteCheckpoint,
  restoreCheckpoint,
} from "../services/agent/checkpoints";
import {
  agentForkPoint,
  clearConversation,
  dismissConversationList,
  rewindAgent,
  seedForkedConversation,
  setConversationTitle,
  noteQueuedByClient,
  submitAgentMessage,
} from "../services/agent/conversation/actions";
import { sendQueuedMessageNow } from "../services/agent/conversation/hostDriver";
import { transferAgent } from "../services/agent/conversation/transfer";
import { localImage } from "../services/agent/localImages";
import {
  clearQueue,
  dequeueMessage,
  enqueueMessage,
  listQueue,
  removeQueuedMessage,
  updateQueuedMessage,
} from "../services/agent/messageQueue";
import {
  pinForHistory,
  setAgentPinned,
  setHistoryPinned,
} from "../services/agent/pins/pins";
import { prepareQuit } from "../services/agent/quit";
import { continueAgentOnRunner } from "../services/agent/runnerHandoff/continueOnRunner";
import { switchAgentRunner } from "../services/agent/runnerHandoff/switchRunner";
import { getStartOptions } from "../services/agent/startOptions";
import {
  getSessionTimeline,
  restoreToTurnEnd,
  undoTurnRestore,
} from "../services/agent/timeline";
import { setViewingSession } from "../services/agent/warmPolicy";
import { noteHumanMessage } from "../services/automation/humanTakeover";
import { defineTypedCommand } from "../services/command/registry";
import {
  addComposerDraftImages,
  clearComposerDraft,
  clearComposerDraftOnSend,
  type DraftWriter,
  getComposerDraft,
  removeComposerDraftImage,
  setComposerDraftElements,
  setComposerDraftImageEdits,
  setComposerDraftText,
} from "../services/composerDrafts/store";
import { importAllCliChats } from "../services/externalChats/importer";
import { generateChatTitle } from "../services/llm/titleGenerator";
import { showAgentNotification } from "../services/notifications/osNotification";
import { wantsInlineImages } from "../services/remote/clientFeatures";
import { routeFrontDeskMessage } from "../services/teammate/frontDeskRouting";

/** Host commands come from the app on this machine. */
const LOCAL_DEVICE = "local-ui";

function localWriter(p: {
  origin?: string;
  client?: DraftWriter["client"];
}): DraftWriter {
  return { device: LOCAL_DEVICE, origin: p.origin, client: p.client };
}

export function registerAgentCommands(): void {
  defineTypedCommand("check_claude_cli", () => checkClaudeCli());
  defineTypedCommand("start_agent", async ({ seedFrom, ...p }) => {
    const agent = await launchAgent({ ...p, fresh: Boolean(seedFrom) });
    if (seedFrom) {
      seedForkedConversation(agent.agent_id, seedFrom, p.resumeSessionId);
    }

    return agent;
  });
  defineTypedCommand("stop_agent", (p) => stopAgent(p.agentId));
  defineTypedCommand("prepare_quit", (p) =>
    prepareQuit(p.stop_agents, p.source),
  );
  defineTypedCommand("restore_agent_at_turn", (p) => restoreAgentAtTurn(p));
  defineTypedCommand("interrupt_agent", (p) => interruptAgent(p.agentId));
  defineTypedCommand("send_agent_message", (p) =>
    sendAgentMessage(p.agentId, p.message, p.images ?? undefined),
  );
  defineTypedCommand("list_agents", (p) => listAgents(p.sessionId));
  defineTypedCommand("respond_to_permission", (p) =>
    respondToPermission(
      p.agentId,
      p.toolUseId,
      p.decision,
      p.allowRule ?? undefined,
      p.allowAll ?? undefined,
      p.denyMessage ?? undefined,
    ),
  );
  defineTypedCommand("set_agent_model", (p) =>
    setAgentModel(p.agentId, p.model),
  );
  defineTypedCommand("set_agent_permission_mode", (p) =>
    setAgentPermissionMode(p.agentId, p.mode),
  );
  defineTypedCommand("agent_set_pinned", (p) => {
    if (p.agentId) {
      return setAgentPinned(p.agentId, p.pinned, "ipc");
    }
    if (p.repoRoot && p.historyId) {
      return setHistoryPinned(p.repoRoot, p.historyId, p.pinned, "ipc");
    }
    throw "agent_set_pinned needs an agentId, or a repoRoot and historyId";
  });
  defineTypedCommand("set_agent_effort", (p) =>
    setAgentEffort(p.agentId, p.level ?? null),
  );
  defineTypedCommand("get_start_options", (p) =>
    getStartOptions(p.sessionId, p.runnerId),
  );
  defineTypedCommand("set_viewing_session", (p) =>
    setViewingSession(p.sessionId, {
      viewerId: p.viewerId,
      runnerId: p.runnerId,
    }),
  );

  defineTypedCommand("create_checkpoint", (p) => createCheckpoint(p.sessionId));
  defineTypedCommand("restore_checkpoint", (p) =>
    restoreCheckpoint(p.sessionId, p.checkpointId),
  );
  defineTypedCommand("delete_checkpoint", (p) =>
    deleteCheckpoint(p.sessionId, p.checkpointId),
  );
  defineTypedCommand("get_session_timeline", (p) =>
    getSessionTimeline(p.sessionId),
  );
  defineTypedCommand("get_line_attribution", (p) =>
    getLineAttribution(p.sessionId),
  );
  defineTypedCommand("restore_turn_end", (p) =>
    restoreToTurnEnd(p.sessionId, p.checkpointId),
  );
  defineTypedCommand("undo_turn_restore", (p) =>
    undoTurnRestore(p.sessionId, p.restoreId),
  );

  defineTypedCommand("save_chat_history", (p) => {
    // An older desktop still saves the chats it folds; the host's own record
    // of a live agent is the one that counts.
    if (p.conversation.agentId && isLive(p.conversation.agentId)) {
      return;
    }
    saveConversation(p.repoRoot, p.conversation);
  });
  defineTypedCommand("list_chat_history", (p) =>
    loadHistoryIndex(p.repoRoot).map((e) =>
      pinForHistory(e) ? { ...e, pinned: true } : e,
    ),
  );
  defineTypedCommand("import_cli_chats", () => importAllCliChats("manual"));
  defineTypedCommand("search_chat_history", (p) =>
    searchChatHistory(p.repoRoot, p.query),
  );
  defineTypedCommand("load_chat_history", (p) => {
    const saved = loadConversation(p.repoRoot, p.historyId);

    // An older client reads image data inline; a huge chat can overflow it.
    return saved && wantsInlineImages()
      ? {
          ...saved,
          messages: saved.messages.map((m) =>
            resolveMessageImages(p.repoRoot, m),
          ),
        }
      : saved;
  });
  defineTypedCommand("chat_image_get", (p) =>
    chatImage({ agentId: p.agentId, repoRoot: p.repoRoot }, p.sha256, p.offset),
  );
  defineTypedCommand("local_image_get", (p) => {
    try {
      return localImage(
        { agentId: p.agentId, sessionId: p.sessionId, repoRoot: p.repoRoot },
        p.path,
        p.offset,
        p.version,
      );
    } catch (e) {
      throw (e as Error).message;
    }
  });
  defineTypedCommand("export_chat", ({ format, ...ref }) =>
    exportAgentChat(ref, format, "ipc"),
  );
  defineTypedCommand("delete_chat_history", (p) =>
    deleteHistoryEntry(p.repoRoot, p.historyId),
  );
  defineTypedCommand("generate_session_title", (p) =>
    generateChatTitle(p.firstMessage),
  );

  defineTypedCommand("get_agent_limit_resume", (p) => limitResumeAt(p.agentId));
  defineTypedCommand("get_agent_limit_handoff", (p) =>
    limitHandoffAccounts(p.agentId),
  );
  defineTypedCommand("handoff_agent_to_account", (p) =>
    handoffAgentToAccount(
      p.agentId,
      p.accountId,
      "limit_card",
      p.includeChildren ?? false,
    ),
  );
  defineTypedCommand("continue_agent_on_runner", (p) =>
    continueAgentOnRunner(p.agentId, p.runnerId, p.source),
  );
  defineTypedCommand("switch_agent_runner", (p) =>
    switchAgentRunner(p.agentId, p.runnerId, p.model),
  );
  defineTypedCommand("transfer_agent", (p) => {
    if (!p.sessionId === !p.repoRoot) {
      throw "Move a chat to either a session or a project";
    }

    return transferAgent(
      p.agentId,
      p.sessionId ? { sessionId: p.sessionId } : { repoRoot: p.repoRoot! },
    );
  });
  defineTypedCommand("dismiss_agent_limit_resume", (p) =>
    dismissLimitResume(p.agentId),
  );
  defineTypedCommand("get_composer_draft", (p) => getComposerDraft(p.agentId));
  defineTypedCommand("set_composer_draft_text", (p) =>
    setComposerDraftText(p.agentId, p.text, localWriter(p)),
  );
  defineTypedCommand("add_composer_draft_images", (p) =>
    addComposerDraftImages(p.agentId, p.images, localWriter(p)),
  );
  defineTypedCommand("remove_composer_draft_image", (p) =>
    removeComposerDraftImage(p.agentId, p.imageId, localWriter(p)),
  );
  defineTypedCommand("set_composer_draft_image_edits", (p) =>
    setComposerDraftImageEdits(p.agentId, p.imageId, p.edits, localWriter(p)),
  );
  defineTypedCommand("set_composer_draft_elements", (p) =>
    setComposerDraftElements(p.agentId, p.elements, localWriter(p)),
  );
  defineTypedCommand("clear_composer_draft", (p) =>
    clearComposerDraft(p.agentId, localWriter(p)),
  );
  defineTypedCommand("list_queued_messages", (p) => listQueue(p.agentId));
  defineTypedCommand("queue_message", async (p) => {
    noteQueuedByClient(p.agentId);
    // Cleared once the message is somewhere: a failed hand-off keeps the draft.
    const routed = await routeFrontDeskMessage(
      p.agentId,
      {
        text: p.text,
        displayText: p.displayText,
        author: p.author,
        images: p.images,
        fromOwner: true,
      },
      LOCAL_DEVICE,
    );
    if (routed) {
      clearComposerDraftOnSend(p.agentId, LOCAL_DEVICE);

      // Nothing waits in the front desk's queue: the message went to the teammate.
      return { id: crypto.randomUUID(), text: p.text, queued_at: Date.now() };
    }
    const queued = enqueueMessage(p.agentId, {
      text: p.text,
      displayText: p.displayText,
      images: p.images,
      author: p.author,
    });
    clearComposerDraftOnSend(p.agentId, LOCAL_DEVICE);

    return queued;
  });
  defineTypedCommand("remove_queued_message", (p) =>
    removeQueuedMessage(p.agentId, p.id),
  );
  defineTypedCommand("update_queued_message", (p) =>
    updateQueuedMessage(p.agentId, p.id, p.text),
  );
  defineTypedCommand("send_queued_message_now", (p) =>
    sendQueuedMessageNow(p.agentId, p.id),
  );
  defineTypedCommand("clear_queued_messages", (p) => clearQueue(p.agentId));
  defineTypedCommand(
    "dequeue_message",
    (p) => dequeueMessage(p.agentId) ?? null,
  );

  // Older desktops publish what they fold; the host folds it itself now.
  defineTypedCommand("publish_agent_snapshot", () => undefined);
  defineTypedCommand("get_agent_snapshot", (p) => {
    const live = readConversation(p.agentId);
    if (!live) {
      return null;
    }
    const repoRoot = wantsInlineImages() ? agentRepoRoot(p.agentId) : null;

    return JSON.stringify(
      repoRoot
        ? {
            ...live,
            messages: live.messages.map((m) =>
              resolveMessageImages(repoRoot, m),
            ),
          }
        : live,
    );
  });
  defineTypedCommand("submit_agent_message", ({ agentId, ...message }) => {
    noteHumanMessage(agentId);
    clearComposerDraftOnSend(agentId, LOCAL_DEVICE);

    return submitAgentMessage(
      agentId,
      { ...message, fromOwner: true },
      { documents: "anywhere", deviceId: LOCAL_DEVICE },
    );
  });
  defineTypedCommand("rewind_agent", ({ agentId, messageId, ...options }) =>
    rewindAgent(agentId, messageId, options),
  );
  defineTypedCommand("agent_fork_point", (p) =>
    agentForkPoint(p.agentId, p.messageId),
  );
  defineTypedCommand("set_agent_title", (p) =>
    setConversationTitle(p.agentId, p.title),
  );
  defineTypedCommand("dismiss_agent_list", (p) =>
    dismissConversationList(p.agentId, p.list),
  );
  defineTypedCommand("clear_agent_transcript", (p) =>
    clearConversation(p.agentId),
  );
  defineTypedCommand("get_agent_transcript", (p) => {
    const page = livePage(p.agentId, { before: p.before, limit: p.limit });
    const repoRoot =
      page && wantsInlineImages() ? agentRepoRoot(p.agentId) : null;

    return page && repoRoot
      ? {
          ...page,
          messages: page.messages.map((m) => resolveMessageImages(repoRoot, m)),
        }
      : page;
  });
  defineTypedCommand("notify_agent", (p) => {
    showAgentNotification(p.payload, { showLocal: p.showLocal });
  });
}
