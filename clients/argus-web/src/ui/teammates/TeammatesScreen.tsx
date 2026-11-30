/**
 * `/teammates`: the named agents on the computer, read like a chat inbox — who,
 * what they are on, when — then the automations no teammate owns.
 */

import { useCallback, useMemo } from "react";
import { loadPhase } from "@argus/client-core";
import {
  Banner,
  Button,
  EmptyState,
  IconBadge,
  Icons,
  InboxItemRow,
  OverflowMenu,
  Spinner,
} from "@argus/peacock";
import { appNavigate } from "../../routing/router";
import { useAutomationsStore } from "../../stores/automations";
import { useConnectionStore } from "../../stores/connection";
import { useTeammatesStore } from "../../stores/teammates";
import { INBOX_REFRESH_MS } from "../automations/useInbox";
import { useLiveRefresh } from "../useLiveRefresh";
import {
  backgroundAutomationsSubtitle,
  standaloneAutomations,
} from "./backgroundAutomations";
import { showTeammatePage } from "./teammateNav";
import { TeammateRow } from "./TeammateRow";
import { useTeammatesRefresh } from "./useTeammates";

/** The trailing row into the standalone automations. */
function BackgroundAutomationsRow({ ready }: { ready: boolean }) {
  const all = useAutomationsStore((s) => s.automations);
  const automations = useMemo(() => standaloneAutomations(all), [all]);
  const poll = useCallback(
    () =>
      void useAutomationsStore
        .getState()
        .refresh({ background: true })
        .catch(() => {}),
    [],
  );
  useLiveRefresh(ready, poll, INBOX_REFRESH_MS);

  return (
    <InboxItemRow
      leading={
        <IconBadge size="lg">
          <Icons.ClockIcon size={18} />
        </IconBadge>
      }
      meta={<Icons.ChevronRightIcon size={12} />}
      subtitle={backgroundAutomationsSubtitle(automations)}
      title="Background automations"
      onOpen={() => appNavigate({ name: "automations" })}
    />
  );
}

export function TeammatesScreen() {
  const ready = useConnectionStore((s) => s.connection === "ready");
  const hasControl = useConnectionStore((s) => s.hasControl());
  const summaries = useTeammatesStore((s) => s.summaries);
  const load = useTeammatesStore((s) => s.load);
  const error = useTeammatesStore((s) => s.error);
  const { clearError, refresh, setEnabled } = useTeammatesStore.getState();
  useTeammatesRefresh(ready);

  const phase = loadPhase(load, summaries.length === 0);
  const browse = () => appNavigate({ name: "teammateGallery" });
  const open = (teammateId: string) =>
    appNavigate({ name: "teammate", teammateId, page: "chat", threadId: null });

  let body;
  if (phase.kind === "loading") {
    body = (
      <div className="aw-center">
        <Spinner />
      </div>
    );
  } else if (phase.kind === "failed") {
    body = (
      <EmptyState
        action={
          <Button size="sm" onClick={() => void refresh().catch(() => {})}>
            Try again
          </Button>
        }
        body={phase.error}
        icon={<Icons.PersonIcon size={18} />}
        title="Teammates unavailable"
      />
    );
  } else if (phase.kind === "empty") {
    body = (
      <EmptyState
        action={
          hasControl && (
            <Button size="sm" onClick={browse}>
              Browse teammates
            </Button>
          )
        }
        body="A teammate is an agent with a name, a memory and duties of its own. It runs its duties on their triggers, and you can talk to it whenever you like."
        icon={<Icons.PersonIcon size={18} />}
        title="No teammates yet"
      />
    );
  } else {
    body = summaries.map((summary) => {
      const { teammate } = summary;

      return (
        <TeammateRow
          actions={
            <OverflowMenu
              items={[
                {
                  label: "Profile",
                  icon: <Icons.PersonIcon size={12} />,
                  onClick: () => showTeammatePage(teammate.id, "profile"),
                },
                // Paused stops its duties and surfaces; talking to it directly still works.
                ...(hasControl
                  ? [
                      {
                        label: teammate.enabled ? "Pause" : "Resume",
                        disabled: !ready,
                        onClick: () =>
                          void setEnabled(teammate.id, !teammate.enabled),
                      },
                    ]
                  : []),
              ]}
              title={`${teammate.name} actions`}
            />
          }
          key={teammate.id}
          summary={summary}
          onOpen={() => open(teammate.id)}
        />
      );
    });
  }

  return (
    <div className="aw-automations">
      {error && (
        <Banner tone="error" onDismiss={clearError}>
          {error}
        </Banner>
      )}
      <div className="aw-inline">
        {hasControl && (
          <Button
            leading={<Icons.PlusIcon size={11} />}
            size="sm"
            onClick={browse}
          >
            New teammate
          </Button>
        )}
        <Button
          leading={<Icons.CalendarIcon size={11} />}
          size="sm"
          variant="secondary"
          onClick={() => appNavigate({ name: "upcoming" })}
        >
          Upcoming
        </Button>
      </div>
      {body}
      {phase.kind !== "loading" && <BackgroundAutomationsRow ready={ready} />}
    </div>
  );
}
