import type { Meta, StoryObj } from "@storybook/react";
import {
  CompactAutomationList,
  CompactAutomationRow,
} from "./CompactAutomationRow";

const meta: Meta<typeof CompactAutomationRow> = {
  title: "Primitives/CompactAutomationRow",
  component: CompactAutomationRow,
  tags: ["autodocs"],
  args: {
    tone: "success",
    name: "Dependency updates",
    trigger: "Every Monday at 9:00",
    timeLabel: "Next in 2d",
    onOpen: () => undefined,
  },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 720 }}>
        <CompactAutomationList>
          <Story />
        </CompactAutomationList>
      </div>
    ),
  ],
};
export default meta;
type Story = StoryObj<typeof CompactAutomationRow>;

export const Succeeded: Story = {};

export const Failed: Story = {
  args: {
    tone: "error",
    name: "Nightly backup check",
    timeLabel: "Next in 13h",
  },
};

export const Running: Story = {
  args: { tone: "accent", timeLabel: "Running" },
};

export const NeverRan: Story = {
  args: {
    tone: "idle",
    name: "Release checklist",
    trigger: "Manual",
    timeLabel: null,
  },
};

export const List: Story = {
  decorators: [],
  render: () => (
    <div style={{ maxWidth: 720 }}>
      <CompactAutomationList>
        <CompactAutomationRow
          name="Triage new issues"
          timeLabel="Next in 1h"
          tone="success"
          trigger="Every hour"
        />
        <CompactAutomationRow
          name="Nightly backup check"
          timeLabel="Next in 13h"
          tone="error"
          trigger="Every day at 2:00"
        />
        <CompactAutomationRow
          name="Release checklist"
          timeLabel="Ran 3d ago"
          tone="warning"
          trigger="Manual"
        />
      </CompactAutomationList>
    </div>
  ),
};
