/**
 * Decisions a sub-agent waits on, lifted to the transcript's foot: nested in
 * an Agent call far up the chat they'd be out of sight and unanswerable.
 */

import { useMemo } from "react";
import { CalloutCard, StatusBulb, ToolCall } from "@argus/peacock";
import type { RemoteMessage } from "../../lib/protocol";
import { usePromptsStore } from "../../stores/prompts";
import { isCallPending, pendingSubagentCalls, promptTitle } from "./pendingCalls";
import { pendingActions, renderMarkdown } from "./TranscriptMessage";
import { type ImageBlock, toToolCallData } from "./toolCallData";
import styles from "./SubagentPrompts.module.css";

export function SubagentPrompts({
  agentId,
  messages,
  imageSrc,
}: {
  agentId: string;
  messages: RemoteMessage[];
  imageSrc: (imageId: string) => string | undefined;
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
  const resolveImageSrc = (block: ImageBlock) =>
    block.imageId ? imageSrc(block.imageId) : undefined;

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
              resolveImageSrc={resolveImageSrc}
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
