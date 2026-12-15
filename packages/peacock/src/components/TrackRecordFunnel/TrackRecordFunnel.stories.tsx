import type { Meta, StoryObj } from "@storybook/react";
import { TrackRecordFunnel } from "./TrackRecordFunnel";

const DISMISSALS = [
  { title: "Bump eslint to v10", reason: "Not this sprint" },
  { title: "Rename the settings store", reason: "Churn for nothing" },
  { title: "Retry flaky e2e", reason: "Already fixed on main" },
  { title: "Split AppState", reason: "Too big for a bot" },
  { title: "Delete old logs", reason: "Wrong folder" },
];

const meta: Meta<typeof TrackRecordFunnel> = {
  title: "Automations/TrackRecordFunnel",
  component: TrackRecordFunnel,
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 560 }}>
        <Story />
      </div>
    ),
  ],
};
export default meta;
type Story = StoryObj<typeof TrackRecordFunnel>;

export const Default: Story = {
  args: {
    funnel: {
      proposed: 12,
      kept: 7,
      merged: 4,
      dismissals: [
        { title: "Rename the settings store", reason: "Not worth the churn." },
      ],
      moreDismissals: 0,
    },
  },
};

/** More than three dismissals: Show All lists the rest in place. */
export const ManyDismissals: Story = {
  args: {
    funnel: {
      proposed: 20,
      kept: 9,
      merged: 6,
      dismissals: DISMISSALS.slice(0, 3),
      moreDismissals: 2,
    },
    allDismissals: DISMISSALS,
  },
};

/** Nothing kept yet. */
export const NothingKept: Story = {
  args: {
    funnel: {
      proposed: 4,
      kept: 0,
      merged: 0,
      dismissals: DISMISSALS.slice(0, 2),
      moreDismissals: 0,
    },
  },
};
