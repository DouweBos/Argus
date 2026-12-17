import type { Meta, StoryObj } from "@storybook/react";
import { useState } from "react";
import {
  type PullRequestCheckGroupData,
  PullRequestCheckGroups,
  type PullRequestCheckRowData,
} from "./PullRequestCheckGroups";
import {
  PullRequestMergeBox,
  type PullRequestMergeBoxProps,
} from "./PullRequestMergeBox";

const meta: Meta<typeof PullRequestCheckGroups> = {
  title: "Components/PullRequestOverview/Checks",
  component: PullRequestCheckGroups,
};
export default meta;
type Story = StoryObj<typeof PullRequestCheckGroups>;

const open = () => {};

const FAILING: PullRequestCheckRowData[] = [
  {
    id: "f1",
    status: "failure",
    title: "CI / test (pull_request)",
    detail: "Failing after 2m",
    required: true,
    onOpen: open,
  },
  {
    id: "f2",
    status: "failure",
    title: "netlify/argus/deploy-preview",
    detail: "Failing after 47s — Deploy failed",
    onOpen: open,
  },
];

const RUNNING: PullRequestCheckRowData[] = [
  {
    id: "r1",
    status: "in_progress",
    title: "CI / build-mac (pull_request)",
    detail: "Started 7 minutes ago",
    required: true,
    onOpen: open,
  },
  {
    id: "r2",
    status: "queued",
    title: "CI / build-windows (pull_request)",
    detail: "Queued",
    onOpen: open,
  },
];

const SKIPPED: PullRequestCheckRowData[] = [
  "release",
  "publish-docs",
  "deploy-web",
].map((job, i) => ({
  id: `s${i}`,
  status: "skipped",
  title: `Release / ${job} (pull_request)`,
  detail: "Skipped 7 minutes ago",
  onOpen: open,
}));

const PASSED: PullRequestCheckRowData[] = [
  "lint",
  "typecheck",
  "unit",
  "android",
  "ios",
  "storybook",
].map((job, i) => ({
  id: `p${i}`,
  status: "success",
  title: `CI / ${job} (pull_request)`,
  detail: `Successful in ${i + 1}m`,
  required: job === "lint",
  onOpen: open,
}));

const group = (
  kind: PullRequestCheckGroupData["kind"],
  noun: string,
  rows: PullRequestCheckRowData[],
): PullRequestCheckGroupData => ({
  kind,
  label: `${rows.length} ${noun} check${rows.length === 1 ? "" : "s"}`,
  rows,
  startsOpen: kind === "failing" || kind === "in_progress",
});

const GROUPS = [
  group("failing", "failing", FAILING),
  group("in_progress", "in progress", RUNNING),
  group("skipped", "skipped", SKIPPED),
  group("passed", "successful", PASSED),
];

const VERDICT: PullRequestMergeBoxProps["verdict"] = {
  kind: "checks_failing",
  tone: "danger",
  headline: "Some checks were not successful",
  reason: "2 failing, 2 in progress, 6 successful checks",
};

function Box({
  groups,
  startUnfolded,
}: {
  groups: PullRequestCheckGroupData[];
  startUnfolded: boolean;
}) {
  const [unfolded, setUnfolded] = useState(startUnfolded);

  return (
    <div style={{ maxWidth: 760, padding: 24 }}>
      <PullRequestMergeBox
        verdict={VERDICT}
        cells={[
          {
            title: "Checks",
            detail: "2 failing · 1 required pending",
            progress: 0.6,
            progressTone: "danger",
            expanded: unfolded,
            onOpen: () => setUnfolded(!unfolded),
          },
          { title: "Reviews", detail: "1 approval", onOpen: open },
          { title: "Comments", detail: "2 unresolved", onOpen: open },
        ]}
        unfolded={
          unfolded ? <PullRequestCheckGroups groups={groups} capped /> : null
        }
      />
    </div>
  );
}

/** The merge box with its Checks cell folded: click it to unfold. */
export const Folded: Story = {
  render: () => <Box groups={GROUPS} startUnfolded={false} />,
};

/** Unfolded: failing and in progress open, skipped and passed folded. */
export const Unfolded: Story = {
  render: () => <Box groups={GROUPS} startUnfolded />,
};

/** Only passing checks: the one group starts folded. */
export const GroupFolded: Story = {
  render: () => (
    <Box groups={[group("passed", "successful", PASSED)]} startUnfolded />
  ),
};

/** More rows than fit: the list scrolls inside the merge box. */
export const ManyRows: Story = {
  render: () => (
    <Box
      groups={[
        group(
          "failing",
          "failing",
          [...FAILING, ...FAILING].map((r, i) => ({ ...r, id: `ff${i}` })),
        ),
        group(
          "in_progress",
          "in progress",
          [...RUNNING, ...RUNNING, ...RUNNING].map((r, i) => ({
            ...r,
            id: `rr${i}`,
          })),
        ),
        group("passed", "successful", PASSED),
      ]}
      startUnfolded
    />
  ),
};

export const Empty: Story = {
  render: () => <Box groups={[]} startUnfolded />,
};

/** The Checks tab: the same groups, full height. */
export const ChecksTab: Story = {
  render: () => (
    <div style={{ maxWidth: 760, padding: 24 }}>
      <PullRequestCheckGroups groups={GROUPS} framed />
    </div>
  ),
};
