/**
 * One transcript message: its bubble, its tool calls with any decision they
 * wait on drawn inline, and its right-click menu (reply, copy, edit, fork).
 */

import { Fragment, memo, type ReactNode, useState } from "react";
import {
  displayBlocks,
  editableText,
  isOptimisticMessage,
  messageMenuOptions,
  messageSenderName,
  assistantChangeOf,
  settingsChangeLabel,
  type ChatImageScope,
} from "@argus/client-core";
import {
  Button,
  ChangeDivider,
  CommandMessage,
  Markdown,
  MessageBubble,
  MessageEditForm,
  MessageHeader,
  type MessageImage,
  MessageQuote,
  messageMenuItems,
  NoteDivider,
  parseQuestions,
  PlanApproval,
  QuestionForm,
  SecretRequestForm,
  ToolCall,
  WakeDivider,
} from "@argus/peacock";
import type { RemoteMessage, RemoteToolCall } from "../../lib/protocol";
import { parseSecretRequest } from "../../lib/secretRequest";
import { useAgentsStore } from "../../stores/agents";
import { useChatImages } from "../../stores/chatImages";
import { usePromptsStore } from "../../stores/prompts";
import { AssistantChange } from "../assistant/AssistantChange";
import { Mermaid } from "../Mermaid";
import { openEntityLink, renderEntityLink } from "./entityLinks";
import { ImageViewer } from "./ImageViewer";
import { McpAppSlot } from "./McpAppSlot";
import { WatchedCiCard } from "./WatchedCiCard";
import { useMessageContextMenu } from "./messageContextMenu";
import { isCallPending } from "./pendingCalls";
import { MessageReferenceCards } from "./ReferenceCardsFor";
import { scrollToMessage } from "./scrollToMessage";
import { useUserTextRenderer } from "./teammateMentionText";
import { ChatImage } from "./ChatImage";
import { useAgentMessageMarkdown } from "./agentMessageImages";
import {
  type ImageBlock,
  blockImageRef,
  mcpLabel,
  toToolCallData,
} from "./toolCallData";

// Deny messages mirror the desktop's ToolCallCard so the agent gets the same
// guidance whichever client answers.
const CANCEL_QUESTION_MSG =
  "The user cancelled the question prompt without answering. Proceed with reasonable assumptions and note them.";
const KEEP_PLANNING_MSG =
  "The user rejected the plan and wants to keep refining it. Incorporate their feedback once provided.";
const planFeedbackMsg = (feedback: string) =>
  `The user wants to refine the plan before approving it. Their feedback:\n\n${feedback}\n\nIncorporate this feedback and propose an updated plan via ExitPlanMode.`;

// Stable identities: fresh array/function props every render would churn
// Peacock's memoized `components`, remounting inline mermaid diagrams.
const renderMermaid = (code: string) => <Mermaid code={code} />;
export const renderMarkdown = (text: string, className?: string) => (
  <Markdown
    className={className}
    text={text}
    renderMermaid={renderMermaid}
    renderEmbed={renderEntityLink}
  />
);

export type Respond = (
  agentId: string,
  toolUseId: string,
  decision: "allow" | "deny",
  message?: string,
) => Promise<void>;

/** Allow/Deny and the secret, AskUserQuestion and ExitPlanMode forms, inline on the pending call. */
export function pendingActions(
  agentId: string,
  tc: RemoteToolCall,
  respond: Respond,
): { pendingForm?: ReactNode; permissionActions?: ReactNode } {
  const secret = parseSecretRequest(tc.name, tc.input);
  if (secret) {
    const { respondSecret } = usePromptsStore.getState();

    return {
      pendingForm: (
        <SecretRequestForm
          label={secret.label}
          reason={secret.reason}
          destination={secret.destination}
          onSubmit={(value) => void respondSecret(agentId, tc.id, value)}
          onDecline={(feedback) =>
            void respondSecret(agentId, tc.id, undefined, feedback)
          }
        />
      ),
    };
  }
  if (tc.name === "AskUserQuestion") {
    const questions = parseQuestions(tc.input);
    if (questions.length > 0) {
      return {
        pendingForm: (
          <QuestionForm
            questions={questions}
            onSubmit={(answer) => respond(agentId, tc.id, "deny", answer)}
            onCancel={() =>
              respond(agentId, tc.id, "deny", CANCEL_QUESTION_MSG)
            }
          />
        ),
      };
    }
  }
  if (tc.name === "ExitPlanMode" && typeof tc.input.plan === "string") {
    return {
      pendingForm: (
        <PlanApproval
          plan={tc.input.plan}
          renderMarkdown={renderMarkdown}
          onApprove={() => respond(agentId, tc.id, "allow")}
          onReject={() => respond(agentId, tc.id, "deny", KEEP_PLANNING_MSG)}
          onSubmitFeedback={(f) =>
            respond(agentId, tc.id, "deny", planFeedbackMsg(f))
          }
        />
      ),
    };
  }

  return {
    permissionActions: (
      <>
        <Button
          variant="primary"
          size="sm"
          onClick={() => respond(agentId, tc.id, "allow")}
        >
          Allow
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => respond(agentId, tc.id, "deny")}
        >
          Deny
        </Button>
      </>
    ),
  };
}

/** What a message's menu does; absent, it has none. */
export interface MessageMenu {
  /** Edit and fork act on a live chat this device controls; otherwise only copy. */
  canChange: boolean;
  /** Reply needs only a live chat this device can send to. */
  canReply: boolean;
  onCopy: (msg: RemoteMessage) => void;
  onReply: (msg: RemoteMessage) => void;
  onEdit: (msg: RemoteMessage) => void;
  onFork: (msg: RemoteMessage) => void;
}

/** An edit in progress on this message. */
export interface MessageEdit {
  busy: boolean;
  error: string | null;
  onSave: (text: string) => void;
  onCancel: () => void;
}

interface TranscriptMessageProps {
  agentId: string;
  msg: RemoteMessage;
  /** Where this chat's images are fetched from: the live agent, or the saved chat. */
  imageScope: ChatImageScope;
  /** Draw decisions waiting on the user; a saved chat has none. */
  live: boolean;
  menu?: MessageMenu;
  edit?: MessageEdit;
  /** Starts a run (a sender-and-time line) or continues one (time on hover); absent outside the timeline. */
  header?: boolean;
  /** What a header calls the agent: its runner, the teammate, or the Assistant. */
  agentName?: string;
  /** Headers name their sender only once someone besides you and the agent has written. */
  namesSenders?: boolean;
}

export const TranscriptMessage = memo(function TranscriptMessage({
  agentId,
  msg,
  imageScope,
  live,
  menu,
  edit,
  header,
  agentName = "Agent",
  namesSenders = false,
}: TranscriptMessageProps) {
  const prompts = usePromptsStore((s) => s.prompts);
  const answered = usePromptsStore((s) => s.answered);
  const respond = usePromptsStore((s) => s.respond);
  const models = useAgentsStore(
    (s) => s.capabilitiesByAgent[agentId]?.models,
  );
  const [viewing, setViewing] = useState<{ src: string; alt: string } | null>(
    null,
  );
  const renderUserText = useUserTextRenderer(msg.teammates);
  const attachments = useChatImages(imageScope, msg.images ?? []);
  const blocks = displayBlocks(msg).map((t) => t.trim());
  const agentMarkdown = useAgentMessageMarkdown(
    imageScope,
    msg.role === "assistant" ? blocks : [],
  );
  // A message of tool calls alone has nothing of its own to act on.
  const options =
    menu && blocks.length > 0
      ? messageMenuOptions(msg, menu.canChange, menu.canReply)
      : null;
  const contextMenu = useMessageContextMenu(
    options && menu
      ? messageMenuItems({
          onCopy: options.copy ? () => menu.onCopy(msg) : undefined,
          onReply: options.reply ? () => menu.onReply(msg) : undefined,
          onEdit: options.edit ? () => menu.onEdit(msg) : undefined,
          onFork: options.fork ? () => menu.onFork(msg) : undefined,
        })
      : [],
  );

  if (msg.wake) {
    return (
      <WakeDivider
        reason={msg.wake.reason}
        label={msg.text_blocks[0] ?? "Picked back up on its own"}
      />
    );
  }

  if (msg.change) {
    return (
      <ChangeDivider
        label={
          settingsChangeLabel(msg.change, models) ?? msg.text_blocks[0] ?? ""
        }
      />
    );
  }

  if (msg.note) {
    // "Sent to @reviewer" opens the teammate's conversation.
    const route = msg.note.route;

    return (
      <NoteDivider
        kind={msg.note.kind}
        label={msg.text_blocks[0] ?? ""}
        onOpen={route ? () => openEntityLink(route) : undefined}
      />
    );
  }

  if (edit) {
    return (
      <MessageEditForm
        busy={edit.busy}
        error={edit.error}
        hint="The chat rewinds to this message; everything after it is discarded."
        initialText={editableText(msg)}
        saveLabel={edit.busy ? "Restoring" : "Edit & restore"}
        timestamp={msg.timestamp}
        onCancel={edit.onCancel}
        onSave={edit.onSave}
      />
    );
  }

  const renderImage = (block: ImageBlock) => (
    <ChatImage imageRef={blockImageRef(block)} scope={imageScope} />
  );
  const images = attachments.map(({ state, load, retry }, i): MessageImage => {
    const alt = `Attachment ${i + 1}`;
    if (state?.status !== "loaded") {
      return { alt, status: state?.status ?? "loading", onRetry: retry, onVisible: load };
    }
    const src = state.url;

    return { src, alt, onActivate: () => setViewing({ src, alt }) };
  });

  const toolCalls =
    msg.tool_calls.length > 0
      ? msg.tool_calls.map((tc) => {
          const change = assistantChangeOf(tc);
          if (change) {
            return <AssistantChange key={tc.id} change={change} />;
          }
          const isPending = isCallPending(agentId, tc, live, {
            prompts,
            answered,
          });
          const { pendingForm, permissionActions } = isPending
            ? pendingActions(agentId, tc, respond)
            : {};

          return (
            <Fragment key={tc.id}>
              <ToolCall
                // The live prompt drives pending rendering: the snapshot's own flag can lag it.
                toolCall={{ ...toToolCallData(tc), pendingPermission: isPending }}
                renderImage={renderImage}
                renderMarkdown={renderMarkdown}
                pendingForm={pendingForm}
                permissionActions={permissionActions}
                onOpenConversation={openEntityLink}
              />
              <McpAppSlot
                agentId={agentId}
                tc={tc}
                pending={isPending || !!tc.pending_permission}
              />
              <WatchedCiCard agentId={agentId} tc={tc} />
            </Fragment>
          );
        })
      : undefined;

  const quoted = msg.quote;

  return (
    <>
    <MessageBubble
      role={msg.role}
      messageId={msg.id}
      mcp={mcpLabel(msg)}
      author={msg.author}
      header={
        header ? (
          <MessageHeader
            align={msg.role === "user" ? "trailing" : "leading"}
            sender={
              namesSenders ? messageSenderName(msg, agentName) : undefined
            }
            timestamp={isOptimisticMessage(msg.id) ? undefined : msg.timestamp}
          />
        ) : undefined
      }
      continuation={header === false}
      tone={msg.is_error ? "error" : undefined}
      timestamp={msg.timestamp}
      toolOnly={blocks.length === 0 && !!toolCalls}
      textBlocks={blocks}
      quote={
        quoted && (
          <MessageQuote
            role={quoted.role}
            text={quoted.text}
            onActivate={() => scrollToMessage(quoted.message_id)}
          />
        )
      }
      content={
        msg.command && (
          <CommandMessage args={msg.command.args} name={msg.command.name} />
        )
      }
      renderMarkdown={
        msg.role === "assistant" ? agentMarkdown.renderMarkdown : renderMarkdown
      }
      renderText={msg.role === "user" ? renderUserText : undefined}
      toolCalls={toolCalls}
      images={images}
      onContextMenu={contextMenu.onContextMenu}
    />
    {msg.role === "assistant" && (
      <MessageReferenceCards agentId={agentId} msg={msg} />
    )}
    {contextMenu.element}
    {agentMarkdown.viewer}
    {viewing && (
      <ImageViewer
        src={viewing.src}
        alt={viewing.alt}
        onClose={() => setViewing(null)}
      />
    )}
    </>
  );
});
