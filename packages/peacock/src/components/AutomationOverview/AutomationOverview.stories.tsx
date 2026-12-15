import {
  automationSentence,
  automationWaitFor,
  formatCost,
  formatRelative,
  formatRunDuration,
  formatTimestamp,
  runOutcomeText,
  runStrip,
  trackRecordFunnel,
} from "@argus/client-core";
import type {
  RemoteAutomationRun,
  RemoteAutomationRunStatus,
} from "@argus/remote-protocol";
import type { Meta, StoryObj } from "@storybook/react";
import { ClockIcon } from "../../icons/Icons";
import {
  FIXTURE_CALIBRATION,
  FIXTURE_DETAIL,
  FIXTURE_MEMORIES,
  fixtureRun,
} from "../AutomationFields/fixtures";
import { AutomationFirstRunCard } from "../AutomationFirstRunCard/AutomationFirstRunCard";
import { AutomationRunRow } from "../AutomationRunRow/AutomationRunRow";
import { AutomationSentence } from "../AutomationSentence/AutomationSentence";
import { AutomationStatusLine } from "../AutomationStatusLine/AutomationStatusLine";
import { Button } from "../Button/Button";
import { IconBadge } from "../IconBadge/IconBadge";
import { RunStrip } from "../RunStrip/RunStrip";
import { TrackRecordFunnel } from "../TrackRecordFunnel/TrackRecordFunnel";
import { AutomationMemorySummary } from "./AutomationMemorySummary";
import { AutomationOverview } from "./AutomationOverview";

const noop = () => undefined;
const HOUR = 3_600_000;
const NOW = Date.now();
const sourceLabel = () => "GitHub issues";
const DETAIL = {
  ...FIXTURE_DETAIL,
  repo_roots: ["/src/Argus", "/src/conductor"],
  autonomy: "propose" as const,
};

const ERRORS: Partial<Record<RemoteAutomationRunStatus, string>> = {
  failed: "Out of credits",
  skipped: "Skipped — no new issues",
};

function runs(statuses: RemoteAutomationRunStatus[]): RemoteAutomationRun[] {
  return statuses.map((status, i) => {
    const started = NOW - (i + 1) * 24 * HOUR;
    const live = status === "running";

    return fixtureRun({
      id: `r${i}`,
      status,
      started_at: live ? NOW - 3 * 60_000 : started,
      finished_at: live ? null : started + (60 + ((i * 47) % 200)) * 1000,
      cost_usd: status === "skipped" ? null : 0.3 + (i % 4) * 0.1,
      unread_report: i === 1,
      trigger_label: i === 4 ? "CI failed" : "Scheduled",
      trigger_item: i === 4 ? "houwert/argus#412" : null,
      error: ERRORS[status] ?? null,
      report_preview: "3 proposals",
    });
  });
}

const HISTORY: RemoteAutomationRunStatus[] = Array.from(
  { length: 30 },
  (_, i) => {
    if (i === 9 || i === 21) {
      return "failed";
    }

    return i === 3 || i === 15 ? "skipped" : "succeeded";
  },
);

function rows(list: RemoteAutomationRun[]) {
  return list.map((run) => (
    <AutomationRunRow
      actions={
        run.status === "running" ? (
          <Button size="sm" variant="danger">
            Cancel
          </Button>
        ) : undefined
      }
      cost={formatCost(run.cost_usd)}
      duration={formatRunDuration(run)}
      fullDate={formatTimestamp(run.started_at)}
      item={run.trigger_item}
      key={run.id}
      outcome={runOutcomeText(run)}
      status={run.status}
      trigger={run.trigger_label ?? run.trigger_reason}
      unread={run.unread_report}
      when={formatRelative(run.started_at)}
      onDelete={run.status === "running" ? undefined : noop}
      onOpen={noop}
    />
  ));
}

function strip(list: RemoteAutomationRun[]) {
  const model = runStrip(list);
  const byId = new Map(list.map((r) => [r.id, r]));

  return (
    <RunStrip
      bars={model.bars.map((bar) => {
        const run = byId.get(bar.id) ?? list[0];

        return {
          ...bar,
          time: formatTimestamp(run.started_at),
          outcome: runOutcomeText(run),
          duration: formatRunDuration(run),
          cost: formatCost(run.cost_usd),
        };
      })}
      summary={model.summary}
      onOpen={noop}
    />
  );
}

const funnel = trackRecordFunnel(FIXTURE_CALIBRATION);

const base = {
  icon: (
    <IconBadge size="lg" tone="accent">
      <ClockIcon size={18} />
    </IconBadge>
  ),
  name: "Morning triage",
  sentence: (
    <AutomationSentence
      parts={automationSentence(DETAIL, { sourceLabel })}
      onOpenPage={noop}
    />
  ),
};

const meta: Meta<typeof AutomationOverview> = {
  title: "Automations/AutomationOverview",
  component: AutomationOverview,
  tags: ["autodocs"],
};
export default meta;
type Story = StoryObj<typeof AutomationOverview>;

const history = runs(HISTORY);

export const HasRuns: Story = {
  args: {
    ...base,
    status: (
      <AutomationStatusLine
        text="Next run tomorrow at 9:00"
        upcoming={["tomorrow at 9:00", "Thu at 9:00", "Fri at 9:00"]}
      />
    ),
    strip: strip(history),
    trackRecord: funnel && <TrackRecordFunnel funnel={funnel} />,
    memory: (
      <AutomationMemorySummary memories={FIXTURE_MEMORIES} onShowAll={noop} />
    ),
    runCount: history.length,
    runs: rows(history),
  },
};

const live = runs(["running", ...HISTORY.slice(1)]);

export const Running: Story = {
  args: {
    ...base,
    status: (
      <AutomationStatusLine
        actionLabel="Open"
        text="Running now · 3m"
        tone="running"
        onAction={noop}
      />
    ),
    strip: strip(live),
    runCount: live.length,
    runs: rows(live),
  },
};

const failing = runs(["failed", "skipped", "succeeded", "failed"]);

export const LastRunFailed: Story = {
  args: {
    ...base,
    status: (
      <AutomationStatusLine
        actionLabel="Open Run"
        text="Last run failed: Out of credits"
        tone="warning"
        onAction={noop}
      />
    ),
    strip: strip(failing),
    runCount: failing.length,
    runs: rows(failing),
  },
};

const SIGNAL = {
  ...DETAIL,
  trigger_kind: "signal" as const,
  signal: {
    on: ["review_requested" as const],
    labels: [],
    fire: "each" as const,
    max_runs_per_hour: 4,
  },
};

export const NeverRun: Story = {
  args: {
    ...base,
    name: "PR review",
    sentence: (
      <AutomationSentence
        parts={automationSentence(SIGNAL, { sourceLabel })}
        onOpenPage={noop}
      />
    ),
    status: <AutomationStatusLine text="Runs when your review is requested" />,
    firstRun: (
      <AutomationFirstRunCard
        sentence={
          <AutomationSentence
            parts={automationSentence(SIGNAL, {
              tense: "firstRun",
              sourceLabel,
            })}
            onOpenPage={noop}
          />
        }
        waitFor={automationWaitFor(SIGNAL)}
        onRunNow={noop}
      />
    ),
    runCount: 0,
  },
};

export const Loading: Story = {
  args: {
    ...base,
    status: <AutomationStatusLine text="Next run tomorrow at 9:00" />,
    loading: true,
    runCount: 0,
  },
};
