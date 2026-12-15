import type { Meta, StoryObj } from "@storybook/react";
import { AutomationStatusLine } from "./AutomationStatusLine";

const noop = () => undefined;

const meta: Meta<typeof AutomationStatusLine> = {
  title: "Automations/AutomationStatusLine",
  component: AutomationStatusLine,
  tags: ["autodocs"],
};
export default meta;
type Story = StoryObj<typeof AutomationStatusLine>;

export const Running: Story = {
  args: {
    text: "Running now · 3m",
    tone: "running",
    actionLabel: "Open",
    onAction: noop,
  },
};

/** Hover the line for the next five. */
export const Scheduled: Story = {
  args: {
    text: "Next run tomorrow at 9:00",
    upcoming: [
      "tomorrow at 9:00",
      "Thu at 9:00",
      "Fri at 9:00",
      "Mon at 9:00",
      "Tue at 9:00",
    ],
  },
};

export const OnATrigger: Story = {
  args: { text: "Runs when an issue is assigned to you" },
};

export const Paused: Story = {
  args: { text: "Paused", actionLabel: "Turn On", onAction: noop },
};

export const Failed: Story = {
  args: {
    text: "Last run failed: Out of credits",
    tone: "warning",
    actionLabel: "Open Run",
    onAction: noop,
  },
};
