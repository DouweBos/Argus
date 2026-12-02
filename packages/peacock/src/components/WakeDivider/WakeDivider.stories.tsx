import type { Meta, StoryObj } from "@storybook/react";
import { WakeDivider } from "./WakeDivider";

const meta: Meta<typeof WakeDivider> = {
  title: "Transcript/WakeDivider",
  component: WakeDivider,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
};
export default meta;
type Story = StoryObj<typeof WakeDivider>;

export const BackgroundAgent: Story = {
  args: { reason: "agent", label: "A background agent finished" },
};

export const BackgroundCommand: Story = {
  args: { reason: "command", label: "A background command finished" },
};

export const ScheduledCheckIn: Story = {
  args: { reason: "scheduled", label: "Scheduled check-in" },
};

export const FromAnotherAgent: Story = {
  args: { reason: "message", label: "Message from another agent" },
};

export const Unnamed: Story = {
  args: { reason: "other", label: "Picked back up on its own" },
};
