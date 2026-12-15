/** The run or pull request a shell tool call waits on (`gh run watch`, `gh pr checks --watch`), live under the call. */

import { useMemo } from "react";
import { watchedCi } from "@argus/client-core";
import { ReferenceCardPlaceholder, ReferenceCards } from "@argus/peacock";
import type { RemoteToolCall } from "../../lib/protocol";
import { useAgentsStore } from "../../stores/agents";
import type { ChecksCardParams } from "../../stores/ciCards";
import { CiRunReference } from "./CiReferenceCards";
import { PullRequestReference } from "./ReferenceItemCards";
import { useChecksCard } from "./useCiCard";

function WatchedChecks({ params }: { params: ChecksCardParams }) {
  const { ref, card, phase } = useChecksCard(params);
  if (phase === "hidden") {
    return null;
  }
  const repo = card?.repo ?? params.repo;
  const number = card?.number ?? params.number;

  if (!repo || !number) {
    return (
      <div ref={ref}>
        {!card && <ReferenceCardPlaceholder kind="pullRequest" />}
      </div>
    );
  }

  return (
    <PullRequestReference
      label={`#${number}`}
      reference={{
        kind: "pullRequest",
        path: `/pull-requests/${repo}/${number}`,
        repo,
        number,
      }}
      watched={params}
    />
  );
}

export function WatchedCiCard({
  agentId,
  tc,
}: {
  agentId: string;
  tc: RemoteToolCall;
}) {
  const sessionId =
    useAgentsStore((s) => s.statusByAgent[agentId]?.session_id) ?? null;
  const command =
    tc.name === "Bash" && typeof tc.input.command === "string"
      ? tc.input.command
      : null;
  const watched = useMemo(
    () => (command ? watchedCi(command) : null),
    [command],
  );
  if (!watched) {
    return null;
  }

  return (
    <ReferenceCards>
      {watched.kind === "run" ? (
        <CiRunReference
          label={`Actions run ${watched.runId}`}
          params={{
            repo: watched.repo,
            runId: watched.runId,
            sessionId,
            source: "tool_call",
          }}
        />
      ) : (
        <WatchedChecks
          params={{
            repo: watched.repo,
            number: watched.number,
            sessionId,
            source: "tool_call",
          }}
        />
      )}
    </ReferenceCards>
  );
}
