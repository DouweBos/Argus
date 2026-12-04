/**
 * The chat for people who don't read code: each turn's work as one friendly
 * line, the agent's last screenshot inline, and decisions in plain words.
 */

import { Fragment, type ReactNode, useMemo } from "react";
import { simpleTranscriptItems } from "@argus/client-core";
import { Button, CalloutCard, ToolResultImage, WorkSteps } from "@argus/peacock";
import type { RemoteMessage, RemoteToolCall } from "../../lib/protocol";
import { usePromptsStore } from "../../stores/prompts";
import { isCallPending } from "./pendingCalls";
import { pendingActions } from "./TranscriptMessage";
import styles from "./SimpleTranscriptRows.module.css";

function Decision({
  agentId,
  call,
  action,
}: {
  agentId: string;
  call: RemoteToolCall;
  action: string;
}) {
  const respond = usePromptsStore((s) => s.respond);
  // Questions, plans and secrets already ask in their own words.
  const { pendingForm } = pendingActions(agentId, call, respond);
  if (pendingForm) {
    return <div className={styles.inset}>{pendingForm}</div>;
  }

  return (
    <div className={styles.inset}>
      <CalloutCard
        tone="accent"
        title={`Can I go ahead and ${action}?`}
        actions={
          <>
            <Button
              variant="primary"
              size="sm"
              onClick={() => void respond(agentId, call.id, "allow")}
            >
              Go ahead
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void respond(agentId, call.id, "deny")}
            >
              Not now
            </Button>
          </>
        }
      />
    </div>
  );
}

export function SimpleTranscriptRows({
  agentId,
  messages,
  agentRunning,
  imageSrc,
  renderMessage,
}: {
  agentId: string;
  messages: RemoteMessage[];
  agentRunning: boolean;
  imageSrc: (imageId: string) => string | undefined;
  renderMessage: (msg: RemoteMessage) => ReactNode;
}) {
  const prompts = usePromptsStore((s) => s.prompts);
  const answered = usePromptsStore((s) => s.answered);
  const items = useMemo(
    () =>
      // Top-level calls only: a sub-agent's decision is answered at the transcript's foot.
      simpleTranscriptItems(messages, agentRunning, (call) =>
        isCallPending(agentId, call, true, { prompts, answered }),
      ),
    [messages, agentRunning, agentId, prompts, answered],
  );

  return (
    <>
      {items.map((item) => {
        switch (item.kind) {
          case "message":
            return <Fragment key={item.id}>{renderMessage(item.message)}</Fragment>;
          case "steps":
            return <WorkSteps key={item.id} labels={item.labels} working={item.working} />;
          case "image": {
            const src = imageSrc(item.imageId);

            return (
              src && (
                <div key={item.id} className={styles.inset}>
                  <ToolResultImage alt="Your app" className={styles.screenshot} src={src} />
                </div>
              )
            );
          }
          case "decision":
            return (
              <Decision key={item.id} action={item.action} agentId={agentId} call={item.call} />
            );
        }
      })}
    </>
  );
}
