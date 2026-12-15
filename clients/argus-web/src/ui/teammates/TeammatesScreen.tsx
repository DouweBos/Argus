/**
 * `/teammates`: the team page. Who is on the team, what each one is doing,
 * what it last said and when it runs next; then the automations no teammate runs.
 */

import { useCallback, useMemo } from "react";
import { loadPhase, scheduleLabel } from "@argus/client-core";
import {
  Banner,
  Button,
  CompactAutomationList,
  CompactAutomationRow,
  EmptyState,
  Icons,
  NowStrip,
  Spinner,
  TeammateCardGrid,
  TeammateCardPrompt,
  TeammatesListView,
} from "@argus/peacock";
import { appNavigate } from "../../routing/router";
import { useAutomationsStore } from "../../stores/automations";
import { useConnectionStore } from "../../stores/connection";
import { useTeammatesStore } from "../../stores/teammates";
import { capture } from "../../telemetry/telemetry";
import { INBOX_REFRESH_MS } from "../automations/useInbox";
import { useLiveRefresh } from "../useLiveRefresh";
import { standaloneAutomations } from "./backgroundAutomations";
import { TeammateCardFor } from "./TeammateCardFor";
import { showTeammatePage } from "./teammateNav";
import {
  backgroundRows,
  backgroundRowTime,
  lastRunTone,
  nowParts,
  type NowPart,
} from "./teammatesList";
import { useTeammatesRefresh } from "./useTeammates";

const BODY =
  "A teammate is an agent with a name, a memory and duties of its own. It runs its duties on their triggers, and you can talk to it whenever you like.";

/** The automations store, polled while the list shows: duties run without telling the browser. */
function useAutomationsRefresh(ready: boolean) {
  const poll = useCallback(
    () =>
      void useAutomationsStore
        .getState()
        .refresh({ background: true })
        .catch(() => {}),
    [],
  );
  useLiveRefresh(ready, poll, INBOX_REFRESH_MS);
}

function openNowPart(part: NowPart) {
  capture("web_teammates_now_opened", { part: part.kind });
  if (part.kind === "working") {
    showTeammatePage(part.teammateId, "chat");
  } else if (part.kind === "reports") {
    appNavigate({ name: "inbox" });
  } else {
    appNavigate({ name: "upcoming" });
  }
}

export function TeammatesScreen() {
  const ready = useConnectionStore((s) => s.connection === "ready");
  const hasControl = useConnectionStore((s) => s.hasControl());
  const summaries = useTeammatesStore((s) => s.summaries);
  const load = useTeammatesStore((s) => s.load);
  const error = useTeammatesStore((s) => s.error);
  const automations = useAutomationsStore((s) => s.automations);
  const runs = useAutomationsStore((s) => s.runs);
  const { clearError, refresh } = useTeammatesStore.getState();
  useTeammatesRefresh(ready);
  useAutomationsRefresh(ready);

  const standalone = useMemo(() => standaloneAutomations(automations), [automations]);
  const parts = useMemo(() => nowParts(summaries, automations), [summaries, automations]);
  const phase = loadPhase(load, summaries.length === 0);
  const browse = () => appNavigate({ name: "teammateGallery" });
  const showBackground = () => appNavigate({ name: "automations" });

  if (phase.kind === "loading") {
    return (
      <div className="aw-center">
        <Spinner />
      </div>
    );
  }
  if (phase.kind === "failed") {
    return (
      <EmptyState
        action={
          <Button size="sm" onClick={() => void refresh().catch(() => {})}>
            Try Again
          </Button>
        }
        body={phase.error}
        icon={<Icons.PersonIcon size={18} />}
        title="Teammates unavailable"
      />
    );
  }
  if (phase.kind === "empty" && standalone.length === 0) {
    return (
      <EmptyState
        action={
          <span className="aw-inline">
            {hasControl && (
              <Button size="sm" onClick={browse}>
                New Teammate
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={showBackground}>
              Background Automations
            </Button>
          </span>
        }
        body={BODY}
        icon={<Icons.PersonIcon size={18} />}
        title="No teammates yet"
      />
    );
  }

  return (
    <>
      {error && (
        <Banner tone="error" onDismiss={clearError}>
          {error}
        </Banner>
      )}
      <TeammatesListView
        background={
          standalone.length > 0
            ? {
                count: standalone.length,
                onShowAll: showBackground,
                rows: (
                  <CompactAutomationList>
                    {backgroundRows(standalone).map((automation) => (
                      <CompactAutomationRow
                        key={automation.id}
                        name={automation.name}
                        timeLabel={backgroundRowTime(automation)}
                        tone={lastRunTone(automation.id, runs)}
                        trigger={scheduleLabel(automation)}
                        onOpen={() =>
                          appNavigate({
                            name: "automation",
                            automationId: automation.id,
                          })
                        }
                      />
                    ))}
                  </CompactAutomationList>
                ),
              }
            : undefined
        }
        now={
          <NowStrip
            parts={parts.map((part) => ({
              id: part.kind,
              label: part.label,
              onClick: () => openNowPart(part),
            }))}
          />
        }
        toolbar={
          <>
            <Button
              leading={<Icons.CalendarIcon size={11} />}
              size="sm"
              variant="secondary"
              onClick={() => appNavigate({ name: "upcoming" })}
            >
              Upcoming
            </Button>
            {hasControl && (
              <Button leading={<Icons.PlusIcon size={11} />} size="sm" onClick={browse}>
                New Teammate
              </Button>
            )}
          </>
        }
      >
        <TeammateCardGrid>
          {summaries.length === 0 ? (
            <TeammateCardPrompt
              body={BODY}
              title="Add your first teammate"
              onClick={hasControl ? browse : undefined}
            />
          ) : (
            summaries.map((summary) => (
              <TeammateCardFor
                automations={automations}
                key={summary.teammate.id}
                summary={summary}
              />
            ))
          )}
        </TeammateCardGrid>
      </TeammatesListView>
    </>
  );
}
