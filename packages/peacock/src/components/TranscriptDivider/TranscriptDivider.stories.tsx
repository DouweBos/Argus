import type { Meta, StoryObj } from "@storybook/react";
import { ClockIcon } from "../../icons/Icons";
import { TranscriptDivider } from "./TranscriptDivider";

const meta: Meta<typeof TranscriptDivider> = {
  title: "Transcript/TranscriptDivider",
  component: TranscriptDivider,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
};
export default meta;
type Story = StoryObj<typeof TranscriptDivider>;

export const Default: Story = {
  args: { icon: <ClockIcon size={13} />, label: "Scheduled check-in" },
};

export const LongLabel: Story = {
  args: {
    icon: <ClockIcon size={13} />,
    label:
      "A label long enough to run out of room wraps onto more lines, centred, with the rules shrinking beside its first line",
  },
};
