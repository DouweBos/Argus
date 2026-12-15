import type { Meta, StoryObj } from "@storybook/react";
import { Button } from "../Button/Button";
import { AutomationRunRow } from "./AutomationRunRow";

const noop = () => undefined;

const meta: Meta<typeof AutomationRunRow> = {
  title: "Automations/AutomationRunRow",
  component: AutomationRunRow,
  tags: ["autodocs"],
  args: {
    when: "2h ago",
    fullDate: "Tue, Nov 3, 09:00",
    trigger: "Scheduled",
    duration: "2m 34s",
    cost: "$0.42",
    onOpen: noop,
    onDelete: noop,
  },
};
export default meta;
type Story = StoryObj<typeof AutomationRunRow>;

/** Right-click for Delete; it is never inline. */
export const Succeeded: Story = {
  args: { status: "succeeded", outcome: "3 proposals" },
};

export const Unread: Story = {
  args: { status: "succeeded", outcome: "3 proposals", unread: true },
};

/** Fired by an event, with the PR it was for as a pill. */
export const ForAnItem: Story = {
  args: {
    status: "succeeded",
    trigger: "CI failed",
    item: "houwert/argus#412",
    outcome: "Drafted a fix on a branch",
  },
};

export const Running: Story = {
  args: {
    status: "running",
    when: "just now",
    trigger: "Run Now",
    outcome: "Running",
    duration: "1m 02s",
    cost: "—",
    onDelete: undefined,
    actions: (
      <Button size="sm" variant="danger">
        Cancel
      </Button>
    ),
  },
};

export const Failed: Story = {
  args: { status: "failed", outcome: "Failed: Out of credits" },
};

export const Skipped: Story = {
  args: {
    status: "skipped",
    outcome: "Skipped: no new issues",
    duration: "3s",
    cost: "—",
  },
};
