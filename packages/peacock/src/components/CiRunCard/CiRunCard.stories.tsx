import type { Meta, StoryObj } from "@storybook/react";
import {
  ReferenceCardPlaceholder,
  ReferenceCards,
} from "../ReferenceCards/ReferenceCards";
import { ReferencePullRequestCard } from "../ReferenceCards/ReferenceItemCards";
import { CiChecks, type CiJobRowData, type CiStatusKind } from "./CiJobList";
import { CiRunCard, CiUnavailableRow } from "./CiRunCard";

const meta: Meta<typeof CiRunCard> = {
  title: "Composites/CiRunCard",
  component: CiRunCard,
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 680 }}>
        <Story />
      </div>
    ),
  ],
};
export default meta;
type Story = StoryObj<typeof CiRunCard>;

const open = () => undefined;

const job = (
  id: string,
  name: string,
  status: CiStatusKind,
  duration?: string,
  detail?: string,
): CiJobRowData => ({ id, name, status, duration, detail, onOpen: open });

const statuses = (rows: CiJobRowData[]) => rows.map((r) => r.status);

const running: CiJobRowData[] = [
  job("1", "build-ios", "in_progress", "3m 12s", "Build · step 4 of 9"),
  job("2", "test-host", "in_progress", "1m 48s", "Run vitest · step 5 of 7"),
  job("3", "build-android", "queued"),
  job("4", "lint", "success", "52s"),
  job("5", "typecheck", "success", "1m 04s"),
  job("6", "gallery", "success", "2m 30s"),
  job("7", "docs", "skipped"),
];

const passed: CiJobRowData[] = [
  "lint",
  "typecheck",
  "test-host",
  "build-ios",
  "build-android",
  "gallery",
  "docs",
].map((name, i) => job(String(i), name, "success", `${i + 1}m 0${i}s`));

const failed: CiJobRowData[] = [
  job("1", "test-host", "failure", "2m 41s", "Run vitest · step 5 of 7"),
  job("2", "build-ios", "failure", "6m 02s", "Build · step 4 of 9"),
  job("3", "lint", "success", "48s"),
  job("4", "typecheck", "success", "1m 10s"),
  job("5", "build-android", "success", "4m 20s"),
  job("6", "gallery", "success", "2m 30s"),
];

const base = {
  workflow: "CI",
  number: 812,
  title: "fix(remote): keep the gateway alive across sleep",
  context: "main · push",
  onOpen: open,
};

export const InProgress: Story = {
  args: {
    ...base,
    status: "in_progress",
    elapsed: "3m 40s",
    progress: { statuses: statuses(running), label: "4 of 7 jobs done" },
    rows: running,
  },
};

export const Queued: Story = {
  args: {
    ...base,
    status: "queued",
    elapsed: "Queued 2m",
    progress: { statuses: [], label: "0 of 0 jobs done" },
    rows: [],
    emptyNote: "Waiting for a runner",
  },
};

export const QueuedWithJobs: Story = {
  args: {
    ...base,
    status: "queued",
    elapsed: "Queued 1m",
    context: "main · push · attempt 2",
    progress: {
      statuses: ["queued", "queued", "queued"],
      label: "0 of 3 jobs done",
    },
    rows: [
      job("1", "lint", "queued"),
      job("2", "test-host", "queued"),
      job("3", "build-ios", "queued"),
    ],
  },
};

/** Folded behind "7 jobs passed", which expands the rows in place. */
export const Success: Story = {
  args: {
    ...base,
    status: "success",
    elapsed: "8m 12s",
    rows: passed,
    shown: 0,
    summary: "7 jobs passed",
  },
};

export const Failure: Story = {
  args: {
    ...base,
    status: "failure",
    elapsed: "6m 20s",
    context: "fix-login-loop · pull_request",
    rows: failed,
    shown: 2,
  },
};

export const Cancelled: Story = {
  args: {
    ...base,
    status: "cancelled",
    elapsed: "1m 55s",
    rows: [
      job("1", "lint", "success", "48s"),
      job("2", "test-host", "cancelled", "1m 02s"),
      job("3", "build-ios", "cancelled"),
    ],
  },
};

export const MoreJobs: Story = {
  args: {
    ...base,
    status: "in_progress",
    elapsed: "12m 03s",
    progress: {
      statuses: [...statuses(running), ...statuses(passed)],
      label: "11 of 14 jobs done",
    },
    rows: [...running, ...passed.map((r) => ({ ...r, id: `p${r.id}` }))],
  },
};

/** "N more jobs" expanded in place, with "Show fewer" to fold them again. */
export const MoreJobsExpanded: Story = {
  args: { ...MoreJobs.args, defaultExpanded: true },
};

/** The last read failed: the state before it stays, and the time stops. */
export const Stale: Story = {
  args: {
    ...InProgress.args,
    stale: "Updated 3m ago",
  },
};

export const NoGh: Story = {
  render: () => (
    <CiUnavailableRow
      label="CI run #812"
      note="Sign in to gh to follow this run"
      onOpen={open}
    />
  ),
};

export const NotFound: Story = {
  render: () => (
    <CiUnavailableRow
      muted
      label="CI run #812"
      note="Can't read this run"
      onOpen={open}
    />
  ),
};

/** GitHub's rate limit before any read: retried every 10 s, the card once a read lands. */
export const RateLimited: Story = {
  render: () => (
    <CiUnavailableRow
      label="CI run #812"
      note="Can't read this run right now"
      onOpen={open}
    />
  ),
};

export const Loading: Story = {
  render: () => <ReferenceCardPlaceholder kind="ciRun" />,
};

const checks: CiJobRowData[] = [
  job("1", "CI / test-host", "failure", "2m 41s", "Run vitest · step 5 of 7"),
  job("2", "CI / build-ios", "in_progress", "4m 02s", "Build · step 4 of 9"),
  job("3", "Preview deploy", "queued", undefined, "Waiting for build"),
  job("4", "CI / lint", "success", "48s"),
];

/** A pull request card whose checks are pending: the same rows, including a check from outside Actions. */
export const PullRequestChecks: Story = {
  render: () => (
    <ReferenceCards>
      <ReferencePullRequestCard
        checks={{ label: "1 check failing", tone: "error" }}
        number={482}
        review={{ label: "Review required", tone: "neutral" }}
        state="open"
        title="Keep the gateway alive across sleep"
        onOpen={open}
      >
        <CiChecks
          progress={{ statuses: statuses(checks), label: "2 of 4 checks done" }}
          rows={checks}
        />
      </ReferencePullRequestCard>
      <ReferencePullRequestCard
        checks={{ label: "All checks have passed", tone: "success" }}
        number={479}
        state="merged"
        title="Checks passed: the rows fold away"
        onOpen={open}
      />
    </ReferenceCards>
  ),
};

/** Under a message, beside the other reference cards. */
export const InReferenceCards: Story = {
  render: () => (
    <ReferenceCards variant="message">
      <CiRunCard
        {...base}
        elapsed="3m 40s"
        progress={{ statuses: statuses(running), label: "4 of 7 jobs done" }}
        rows={running}
        status="in_progress"
      />
      <CiRunCard
        {...base}
        elapsed="6m 20s"
        number={811}
        rows={failed}
        shown={2}
        status="failure"
      />
    </ReferenceCards>
  ),
};
