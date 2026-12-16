/** A saved signal automation's Following section, wired to the computer; list only without control. */

import type { SignalFollow } from "@argus/client-core";
import type { RemoteAutomationDetail } from "@argus/remote-protocol";
import { FollowingList } from "@argus/peacock";
import { useState } from "react";
import { appNavigate } from "../../routing/router";
import {
  addFollow,
  catchUpFollow,
  extendFollow,
  removeFollow,
} from "../../stores/automationFollows";
import { useAutomationsStore } from "../../stores/automations";
import { useConnectionStore } from "../../stores/connection";
import { useTeammatesStore } from "../../stores/teammates";

const NO_FOLLOWS: SignalFollow[] = [];

/** A pull request opens on its screen in Argus; the rest have none on the web, so the browser. */
function openFollow(follow: SignalFollow): void {
  const { repo, number } = follow.ref;
  const slash = repo?.lastIndexOf("/") ?? -1;
  if (follow.kind === "pull_request" && repo && number && slash > 0) {
    appNavigate({
      name: "pullRequest",
      owner: repo.slice(0, slash),
      repo: repo.slice(slash + 1),
      number,
    });

    return;
  }
  window.open(follow.url, "_blank", "noopener,noreferrer");
}

export function AutomationFollowing({
  automationId,
  teammateId,
  onAdded,
}: {
  automationId: string;
  teammateId: string | null;
  /** The automation as the computer saved it after an Add, which may have switched events on. */
  onAdded: (automation: RemoteAutomationDetail) => void;
}) {
  const hasControl = useConnectionStore((s) => s.hasControl());
  const follows = useAutomationsStore(
    (s) => s.detailById[automationId]?.follows ?? NO_FOLLOWS,
  );
  const handle = useTeammatesStore((s) =>
    teammateId
      ? (s.summaries.find((t) => t.teammate.id === teammateId)?.teammate
          .handle ?? null)
      : null,
  );
  const [error, setError] = useState<string | null>(null);

  const act = (work: Promise<void>) => {
    setError(null);
    work.catch((err: unknown) =>
      setError(err instanceof Error ? err.message : String(err)),
    );
  };

  return (
    <FollowingList
      actions={{
        onOpen: (id) => {
          const follow = follows.find((f) => f.id === id);
          if (follow) {
            openFollow(follow);
          }
        },
        onExtend: (id, endsAt) => act(extendFollow(automationId, id, endsAt)),
        onCatchUp: (id) =>
          act(
            catchUpFollow(automationId, id).then((runId) =>
              appNavigate({ name: "automationRun", automationId, runId }),
            ),
          ),
        onRemove: (id) => act(removeFollow(automationId, id)),
      }}
      error={error}
      follows={follows}
      handle={handle}
      onAdd={
        hasControl
          ? (url) => addFollow(automationId, url).then(onAdded)
          : undefined
      }
    />
  );
}
