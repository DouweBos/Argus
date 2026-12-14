import type { Meta, StoryObj } from "@storybook/react";
import { MessageHeader, MessageTime } from "./MessageTime";

const meta: Meta<typeof MessageHeader> = {
  title: "Chat/MessageTime",
  component: MessageHeader,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
};
export default meta;
type Story = StoryObj<typeof MessageHeader>;

const at = Date.parse("2026-12-14T15:44:00Z");

/** An agent's run: its name, then the time; hover the time for the full date and time. */
export const AgentHeader: Story = {
  args: { sender: "Claude Code", timestamp: at },
};

/** Your own run, over the trailing bubble. */
export const UserHeader: Story = {
  args: { sender: "You", timestamp: at, align: "trailing" },
};

/** A chat between you and the agent alone: the bubble's side says who, so only the time shows. */
export const Unnamed: Story = {
  args: { timestamp: at },
};

/** A guest's message in a huddle names them. */
export const GuestHeader: Story = {
  args: { sender: "Sam Rivera", timestamp: at, align: "trailing" },
};

/** Not on the computer yet. */
export const Sending: Story = {
  args: { sender: "You", align: "trailing" },
};

/** The time alone, as the gutter shows it on a continuation. */
export const TimeOnly: Story = {
  render: () => <MessageTime timestamp={at} />,
};
