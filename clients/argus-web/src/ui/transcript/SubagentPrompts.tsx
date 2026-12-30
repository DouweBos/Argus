/**
 * Decisions a sub-agent waits on, lifted to the transcript's foot: nested in
 * an Agent call far up the chat they'd be out of sight and unanswerable.
 */

import { useMemo } from "react";
import type { ChatImageScope } from "@argus/client-core";
import { CalloutCard, StatusBulb, ToolCall } from "@argus/peacock";
import type { RemoteMessage } from "../../lib/protocol";
import { usePromptsStore } from "../../stores/prompts";
import { isCallPending, pendingSubagentCalls, promptTitle } from "./pendingCalls";
import { pendingActions, renderMarkdown } from "./TranscriptMessage";
import { ChatImage } from "./ChatImage";
import { type ImageBlock, blockImageRef, toToolCallData } from "./toolCallData";
import styles from "./SubagentPrompts.module.css";

export function SubagentPrompts({
  agentId,
  messages,
}: {
  agentId: string;
  messages: RemoteMessage[];
}) {
  const prompts = usePromptsStore((s) => s.prompts);
  const answered = usePromptsStore((s) => s.answered);
  const respond = usePromptsStore((s) => s.respond);
  const pending = useMemo(
    () =>
      pendingSubagentCalls(messages, (tc) =>
        isCallPending(agentId, tc, true, { prompts, answered }),
      ),
    [messages, agentId, prompts, answered],
  );
  if (pending.length === 0) {
    return null;
  }
  const scope: ChatImageScope = { agentId };
  const renderImage = (block: ImageBlock) => (
    <ChatImage imageRef={blockImageRef(block)} scope={scope} />
  );

  return (
    <div className={styles.list}>
      {pending.map((tc) => {
        const { pendingForm, permissionActions } = pendingActions(
          agentId,
          tc,
          respond,
        );

        return (
          <CalloutCard
            key={tc.id}
            tone="warning"
            leading={<StatusBulb tone="warning" size="sm" pulse />}
            title={promptTitle(tc)}
          >
            <ToolCall
              toolCall={{ ...toToolCallData(tc), pendingPermission: true }}
              renderImage={renderImage}
              renderMarkdown={renderMarkdown}
              pendingForm={pendingForm}
              permissionActions={permissionActions}
            />
          </CalloutCard>
        );
      })}
    </div>
  );
}
