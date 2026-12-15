import type { Meta, StoryObj } from "@storybook/react";
import { NowStrip } from "./NowStrip";

const meta: Meta<typeof NowStrip> = {
  title: "Primitives/NowStrip",
  component: NowStrip,
  tags: ["autodocs"],
};
export default meta;
type Story = StoryObj<typeof NowStrip>;

const noop = () => undefined;

export const Everything: Story = {
  args: {
    parts: [
      { id: "working", label: "2 working now", onClick: noop },
      { id: "reports", label: "3 new reports", onClick: noop },
      { id: "upcoming", label: "next duty Wed at 9:00", onClick: noop },
    ],
  },
};

export const OnlyUpcoming: Story = {
  args: {
    parts: [{ id: "upcoming", label: "next duty at 14:30", onClick: noop }],
  },
};

/** Nothing working, unread or scheduled: the strip is hidden. */
export const Quiet: Story = { args: { parts: [] } };
