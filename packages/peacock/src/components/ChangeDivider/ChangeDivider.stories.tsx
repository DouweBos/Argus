import type { Meta, StoryObj } from "@storybook/react";
import { ChangeDivider } from "./ChangeDivider";

const meta: Meta<typeof ChangeDivider> = {
  title: "Transcript/ChangeDivider",
  component: ChangeDivider,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
};
export default meta;
type Story = StoryObj<typeof ChangeDivider>;

export const RunnerSwitch: Story = {
  args: { label: "Switched to Codex · GPT-5.5" },
};

export const ModelOnly: Story = {
  args: { label: "Model changed to Sonnet 5.5" },
};

export const EffortOnly: Story = {
  args: { label: "Effort changed to High" },
};

export const ModelAndEffort: Story = {
  args: { label: "Sonnet 5.5 · High effort" },
};
