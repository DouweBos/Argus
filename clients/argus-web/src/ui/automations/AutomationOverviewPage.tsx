/**
 * `/automations/:automationId`: what it does in one sentence, where it stands,
 * its last thirty runs, its track record and memories, and every run.
 */

import type {
  AutomationSection,
  AutomationStatusAction,
  AutomationStatusLine as StatusLine,
} from "@argus/client-core";
import {
  automationSentence,
  automationStatusLine,
  automationWaitFor,
  formatCost,
  formatRelative,
  formatRunDuration,
  formatTimestamp,
  isRunActive,
  localTimezone,
  nextFireTimes,
  runOutcomeText,
  runStrip,
  trackRecordFunnel,
  whenLabel,
} from "@argus/client-core";
import type {
  RemoteAutomation,
  RemoteAutomationDetail,
  RemoteAutomationRun,
} from "@argus/remote-protocol";
import {
  AutomationFirstRunCard,
  AutomationMemorySummary,
  AutomationOverview,
  AutomationRunRow,
  AutomationSentence,
  AutomationStatusLine,
  Button,
  IconBadge,
  Icons,
  RunStrip,
  TeammateAvatar,
  TrackRecordFunnel,
} from "@argus/peacock";
import { useEffect, useState } from "react";
import { appNavigate } from "../../routing/router";
import { useAutomationsStore } from "../../stores/automations";
import { useTeammatesStore } from "../../stores/teammates";
import { capture } from "../../telemetry/telemetry";

const ACTION_LABELS: Record<AutomationStatusAction["kind"], string> = {
  open: "Open",
  turnOn: "Turn On",
  openRun: "Open Run",
};

function statusTone(
  status: StatusLine,
): "neutral" | "running" | "warning" {
  if (status.state.kind === "running") {
    return "running";
  }

  return status.warning ? "warning" : "neutral";
}

/** Ticks while a run is going, so "Running now · 3m" counts up. */
function useNow(live: boolean): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!live) {
      return;
    }
    const id = window.setInterval(() => setNow(new Date()), 30_000);

    return () => window.clearInterval(id);
  }, [live]);

  return now;
}

export interface AutomationOverviewPageProps {
  automation: RemoteAutomation;
  /** What the computer holds; null while it loads. */
  detail: RemoteAutomationDetail | null;
  /** Newest first. */
  runs: RemoteAutomationRun[];
  runsLoaded: boolean;
  hasControl: boolean;
  projectName: (repoRoot: string) => string;
  sourceLabel: (sourceId: string) => string;
  onOpenPage: (page: AutomationSection) => void;
}

export function AutomationOverviewPage({
  automation,
  detail,
  hasControl,
  onOpenPage,
  projectName,
  runs,
  runsLoaded,
  sourceLabel,
}: AutomationOverviewPageProps) {
  const memories = useAutomationsStore((s) => s.memoriesById[automation.id]);
  const calibration = useAutomationsStore(
    (s) => s.calibrationById[automation.id],
  );
  const triggering = useAutomationsStore((s) =>
    s.triggering.includes(automation.id),
  );
  const owner = useTeammatesStore((s) =>
    s.summaries.find((t) => t.teammate.id === automation.teammate_id),
  )?.teammate;
  const store = useAutomationsStore.getState;
  const now = useNow(runs.some(isRunActive));

  const openRun = (runId: string) =>
    appNavigate({ name: "automationRun", automationId: automation.id, runId });
  const openPage = (page: AutomationSection) => {
    if (page !== "instructions") {
      capture("web_automation_overview_used", {
        action: "sentence_link",
        page,
      });
    }
    onOpenPage(page);
  };
  const runNow = () => {
    capture("web_automation_overview_used", { action: "first_run" });
    void store().runNow(automation.id);
  };

  const status = automationStatusLine(automation, detail, runs, now);
  const act = (action: AutomationStatusAction) => {
    capture("web_automation_overview_used", { action: "status_action" });
    if (action.kind === "turnOn") {
      void store().setEnabled(automation.id, true);
    } else {
      openRun(action.runId);
    }
  };
  const upcoming =
    status.state.kind === "scheduled" &&
    detail?.trigger_kind === "schedule" &&
    detail.cron
      ? nextFireTimes(
          detail.cron,
          detail.timezone || localTimezone(),
          5,
          now.getTime(),
        ).map((at) => whenLabel(at, now))
      : [];
  const sentenceOptions = { projectName, sourceLabel };
  const funnel = trackRecordFunnel(calibration);
  const strip = runStrip(runs, now);
  const byId = new Map(runs.map((r) => [r.id, r]));
  const showAll = (then?: () => void) => {
    capture("web_automation_overview_used", { action: "show_all" });
    then?.();
  };

  return (
    <AutomationOverview
      firstRun={
        runsLoaded && runs.length === 0 && detail ? (
          <AutomationFirstRunCard
            sentence={
              <AutomationSentence
                parts={automationSentence(detail, {
                  ...sentenceOptions,
                  tense: "firstRun",
                })}
                onOpenPage={openPage}
              />
            }
            starting={triggering || automation.running}
            waitFor={automationWaitFor(detail)}
            onRunNow={hasControl ? runNow : undefined}
          />
        ) : undefined
      }
      icon={
        owner ? (
          <TeammateAvatar
            avatar={owner.avatar}
            color={owner.color}
            name={owner.name}
            size={40}
          />
        ) : (
          <IconBadge size="lg" tone="accent">
            <Icons.ClockIcon size={18} />
          </IconBadge>
        )
      }
      loading={!runsLoaded}
      memory={
        memories && memories.length > 0 ? (
          <AutomationMemorySummary
            memories={memories}
            onShowAll={() => showAll(() => onOpenPage("memory"))}
          />
        ) : undefined
      }
      name={automation.name}
      runCount={runs.length}
      runs={runs.map((run) => (
        <AutomationRunRow
          actions={
            hasControl && isRunActive(run) ? (
              <Button
                size="sm"
                variant="danger"
                onClick={() => void store().cancelRun(run.id)}
              >
                Cancel
              </Button>
            ) : undefined
          }
          cost={formatCost(run.cost_usd)}
          duration={formatRunDuration(run, now.getTime())}
          fullDate={new Date(run.started_at).toLocaleString()}
          item={run.trigger_item}
          key={run.id}
          outcome={runOutcomeText(run)}
          status={run.status}
          trigger={run.trigger_label ?? run.trigger_reason}
          unread={run.unread_report && !isRunActive(run)}
          when={formatRelative(run.started_at, now.getTime())}
          onDelete={
            hasControl && !isRunActive(run)
              ? () => void store().deleteRun(run.id)
              : undefined
          }
          onOpen={() => openRun(run.id)}
        />
      ))}
      sentence={
        detail && (
          <AutomationSentence
            parts={automationSentence(detail, sentenceOptions)}
            onOpenPage={openPage}
          />
        )
      }
      status={
        <AutomationStatusLine
          actionLabel={status.action ? ACTION_LABELS[status.action.kind] : undefined}
          text={status.text}
          tone={statusTone(status)}
          upcoming={upcoming}
          onAction={
            status.action && (hasControl || status.action.kind !== "turnOn")
              ? () => status.action && act(status.action)
              : undefined
          }
        />
      }
      strip={
        runs.length > 0 && (
          <RunStrip
            bars={strip.bars.flatMap((bar) => {
              const run = byId.get(bar.id);

              return run
                ? [
                    {
                      ...bar,
                      time: formatTimestamp(run.started_at),
                      outcome: runOutcomeText(run),
                      duration: formatRunDuration(run, now.getTime()),
                      cost: formatCost(run.cost_usd),
                    },
                  ]
                : [];
            })}
            summary={strip.summary}
            onOpen={(runId) => {
              capture("web_automation_overview_used", { action: "strip_run" });
              openRun(runId);
            }}
          />
        )
      }
      trackRecord={
        funnel && (
          <TrackRecordFunnel
            allDismissals={calibration?.dismissals}
            funnel={funnel}
            onShowAll={() => showAll()}
          />
        )
      }
    />
  );
}
