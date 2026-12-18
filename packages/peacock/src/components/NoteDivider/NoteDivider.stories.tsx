import type { Meta, StoryObj } from "@storybook/react";
import { NoteDivider } from "./NoteDivider";

const meta: Meta<typeof NoteDivider> = {
  title: "Transcript/NoteDivider",
  component: NoteDivider,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
};
export default meta;
type Story = StoryObj<typeof NoteDivider>;

export const LimitResume: Story = {
  args: { kind: "limit", label: "Continuing at 14:00" },
};

export const AccountSwitch: Story = {
  args: { kind: "account", label: "Switched to the Work account" },
};

export const Info: Story = {
  args: { kind: "info", label: "Restored from a saved chat" },
};

export const LongLabel: Story = {
  args: {
    kind: "limit",
    label:
      "Your Claude plan reached its limit. This chat carries on at 14:00, when the plan resets.",
  },
};

/** A front desk hand-off: clicking opens the teammate's conversation. */
export const Linked: Story = {
  args: {
    kind: "info",
    label: "Sent to @reviewer",
    onOpen: () => {},
  },
};
