import type { Meta, StoryObj } from "@storybook/react";
import { AgentStoppedCard } from "./AgentStoppedCard";

const meta: Meta<typeof AgentStoppedCard> = {
  title: "Components/AgentStoppedCard",
  component: AgentStoppedCard,
  parameters: { layout: "padded" },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 560 }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;

type Story = StoryObj<typeof AgentStoppedCard>;

const crashed = {
  title: "The agent crashed",
  detail: "Its process exited with an error.",
};

export const Resumable: Story = {
  args: { ...crashed, onResume: () => {} },
};

export const NotResumable: Story = {
  args: {
    title: "The agent crashed",
    detail:
      "It stopped before its conversation started, so it can't be resumed. Start a new agent in this session instead.",
    onStartNew: () => {},
  },
};

export const DiskFull: Story = {
  args: {
    title: "The disk is full",
    detail:
      "The agent stopped because this computer ran out of disk space. Free up some space, then resume.",
    tone: "warning",
    onResume: () => {},
  },
};

export const Resuming: Story = {
  args: { ...crashed, onResume: () => {}, busy: true },
};

export const Failed: Story = {
  args: {
    title: "The disk is full",
    detail:
      "The agent stopped because this computer ran out of disk space. Free up some space, then resume.",
    tone: "warning",
    onResume: () => {},
    error: "The disk is still full. Free up some space, then resume.",
  },
};

export const NoReason: Story = {
  args: { title: "The agent stopped", onResume: () => {} },
};

export const ReadOnly: Story = {
  args: crashed,
};
