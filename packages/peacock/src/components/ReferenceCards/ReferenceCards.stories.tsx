import type { Meta, StoryObj } from "@storybook/react";
import { BranchIcon } from "../../icons/Icons";
import { RunStatusBadge } from "../AutomationRunView/AutomationRunView";
import { Badge } from "../Badge/Badge";
import { IssueCard } from "../IssueCard/IssueCard";
import { ProposalCard } from "../ProposalCard/ProposalCard";
import { RunHistoryRow } from "../RunHistoryRow/RunHistoryRow";
import { SessionCard } from "../SessionCard/SessionCard";
import {
  ReferenceCardPlaceholder,
  ReferenceCards,
  ReferenceGoneRow,
} from "./ReferenceCards";
import {
  ReferenceAgentCard,
  ReferencePullRequestCard,
} from "./ReferenceItemCards";

const meta: Meta<typeof ReferenceCards> = {
  title: "Composites/ReferenceCards",
  component: ReferenceCards,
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
type Story = StoryObj<typeof ReferenceCards>;

const open = () => undefined;

const running = (
  <ReferenceAgentCard
    key="a1"
    meta="2m ago"
    name="Fix login loop"
    session="fix-login-loop"
    status="running"
    task="Users bounce back to /login after the OAuth callback"
    onOpen={open}
  />
);

const failed = (
  <ReferenceAgentCard
    key="a2"
    meta="blocked"
    name="Bump the simulator runtime"
    session="sim-runtime-18"
    status="error"
    task="Move CI to the iOS 18.2 runtime"
    onOpen={open}
  />
);

const pullRequest = (
  <ReferencePullRequestCard
    key="pr"
    checks={{ label: "All checks have passed", tone: "success" }}
    number={482}
    review={{ label: "Review required", tone: "warning" }}
    state="open"
    title="Fix login loop after OAuth callback"
    onOpen={open}
  />
);

const issue = (
  <IssueCard
    key="issue"
    assignee={{ name: "Douwe" }}
    identifier="ARG-212"
    priority={2}
    statusColor={null}
    statusType="started"
    title="Login loops back to /login on Safari"
    onClick={open}
  />
);

const proposal = (title: string, confidence: number) => (
  <ProposalCard
    key={title}
    confidence={confidence}
    meta={<Badge tone="neutral">Nightly triage</Badge>}
    primary={{ kind: "start", label: "Start", onClick: open }}
    summary="Three sessions have been idle for a week with nothing to merge."
    title={title}
    onDismiss={open}
  />
);

const session = (
  <SessionCard
    key="session"
    framed
    interactive
    diff={{ added: 128, removed: 14 }}
    icon={<BranchIcon size={13} />}
    status={{ label: "in review", tone: "neutral" }}
    subtitle="fix-login-loop"
    title="Fix login loop"
    onSelect={open}
  />
);

const run = (
  <RunHistoryRow
    key="run"
    cost="$0.42"
    duration="3m 12s"
    name="Nightly triage"
    startedAt="Today 07:30"
    status={<RunStatusBadge status="succeeded" />}
    triggerReason="Three proposals, two sessions cleaned up"
    variant="card"
    onClick={open}
  />
);

export const AgentsPullRequestAndIssue: Story = {
  render: () => (
    <ReferenceCards>
      {running}
      {failed}
      {pullRequest}
      {issue}
    </ReferenceCards>
  ),
};

export const ProposalsAndSession: Story = {
  render: () => (
    <ReferenceCards>
      {proposal("Clean up three idle sessions", 0.85)}
      {proposal("Close the stale SSDP branch", 0.6)}
      {proposal("Retry the flaky simulator boot", 0.35)}
      {session}
    </ReferenceCards>
  ),
};

export const LoadingAndGone: Story = {
  render: () => (
    <ReferenceCards>
      <ReferenceCardPlaceholder key="l1" kind="agent" />
      <ReferenceCardPlaceholder key="l2" kind="pullRequest" />
      <ReferenceGoneRow key="g1" kind="session" label="Old spike session" />
      <ReferenceGoneRow key="g2" kind="run" label="Nightly triage" />
    </ReferenceCards>
  ),
};

/** Past six, the rest fold into "N more", which expands in place. */
export const MoreThanSix: Story = {
  render: () => (
    <ReferenceCards>
      {running}
      {failed}
      {pullRequest}
      {issue}
      {session}
      {run}
      <ReferenceGoneRow key="g" kind="proposal" label="Dismissed proposal" />
      <ReferenceAgentCard
        key="a3"
        meta="idle"
        name="Write the release notes"
        status="idle"
        onOpen={open}
      />
    </ReferenceCards>
  ),
};

/** Under a message bubble, in line with its text. */
export const UnderAMessage: Story = {
  render: () => (
    <ReferenceCards variant="message">
      {running}
      {pullRequest}
    </ReferenceCards>
  ),
};
