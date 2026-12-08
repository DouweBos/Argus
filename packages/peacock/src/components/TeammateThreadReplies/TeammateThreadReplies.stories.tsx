import type { Meta, StoryObj } from "@storybook/react";
import { TeammateThreadReplies } from "./TeammateThreadReplies";

const meta: Meta<typeof TeammateThreadReplies> = {
  title: "Primitives/TeammateThreadReplies",
  component: TeammateThreadReplies,
  tags: ["autodocs"],
  args: {
    surface: "slack",
    label: "3 replies · last reply 2m ago",
    onOpen: () => undefined,
  },
};
export default meta;
type Story = StoryObj<typeof TeammateThreadReplies>;

export const Slack: Story = {};

export const Unread: Story = { args: { unread: true } };

export const Open: Story = { args: { active: true } };

export const Linear: Story = {
  args: { surface: "linear", label: "1 reply · last reply 1h ago" },
};

export const Handoff: Story = { args: { surface: "handoff", label: "Reply" } };

export const MonitorOnly: Story = { args: { label: "View thread" } };
