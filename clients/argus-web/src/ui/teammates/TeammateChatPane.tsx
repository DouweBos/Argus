/** One teammate thread: its transcript, why its last turn stopped, and its composer. */

import { useEffect, useState } from "react";
import {
  describeError,
  threadFailureDetail,
  threadFailureTitle,
} from "@argus/client-core";
import { Banner, Button, Icons } from "@argus/peacock";
import { useAgentsStore } from "../../stores/agents";
import { useConnectionStore } from "../../stores/connection";
import { useTeammatesStore } from "../../stores/teammates";
import { AgentDock } from "../MonitorPanes";
import { AgentTranscript, type TranscriptInterleave } from "../transcript/AgentTranscript";
import styles from "./TeammateConversation.module.css";

export function TeammateChatPane({
  agentId,
  interleave,
  teammateId,
  threadId,
}: {
  teammateId: string;
  threadId: string;
  agentId: string;
  /** The side threads anchored in the main chat. */
  interleave?: TranscriptInterleave;
}) {
  const ready = useConnectionStore((s) => s.connection === "ready");
  const hasControl = useConnectionStore((s) => s.hasControl());
  const failure = useTeammatesStore(
    (s) => s.threadsById[teammateId]?.find((t) => t.id === threadId)?.failure ?? null,
  );
  const agentStatus = useAgentsStore((s) => s.statusByAgent[agentId]?.status);
  const [resuming, setResuming] = useState(false);
  const store = useTeammatesStore.getState;
  const name = useTeammatesStore(
    (s) =>
      s.summaries.find((t) => t.teammate.id === teammateId)?.teammate.name ??
      s.detailById[teammateId]?.teammate.name,
  );

  // A turn ending is when its failure lands on the thread.
  useEffect(() => {
    if (ready && agentStatus) {
      void store()
        .loadThreads(teammateId)
        .catch(() => {});
    }
  }, [ready, agentStatus, teammateId, store]);

  const resume = async () => {
    setResuming(true);
    try {
      await store().resumeThread(teammateId, threadId);
    } catch (err) {
      useTeammatesStore.setState({
        error: `Couldn't resume the conversation — ${describeError(err)}`,
      });
    } finally {
      setResuming(false);
    }
  };

  return (
    <>
      <div className={`aw-main ${styles.scroller}`}>
        <AgentTranscript
          agentId={agentId}
          agentName={name}
          interleave={interleave}
          key={agentId}
        />
      </div>
      {failure && (
        <Banner
          className={styles.failure}
          leading={<Icons.WarningIcon size={12} />}
          tone={failure.kind === "limit" ? "warning" : "error"}
          trailing={
            hasControl && (
              <Button disabled={resuming} size="sm" onClick={() => void resume()}>
                Resume
              </Button>
            )
          }
        >
          <span className={styles.failureTitle}>
            {threadFailureTitle(failure.kind)}
          </span>
          {threadFailureDetail(failure)}
        </Banner>
      )}
      <AgentDock agentId={agentId} className={styles.dock} key={agentId} />
    </>
  );
}
