import type { Meta, StoryObj } from "@storybook/react";
import { WorkSteps } from "./WorkSteps";

const meta: Meta<typeof WorkSteps> = {
  title: "Components/WorkSteps",
  component: WorkSteps,
  tags: ["autodocs"],
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "A turn's tool calls as one friendly line, for a chat read by people who don't read code. The labels come from `simpleTranscriptItems` in `@argus/client-core`.",
      },
    },
  },
};

export default meta;

type Story = StoryObj<typeof WorkSteps>;

export const Working: Story = {
  args: { labels: ["Working on your app"], working: true },
};

export const TryingItOut: Story = {
  args: { labels: ["Trying it on the iPhone"], working: true },
};

export const Done: Story = {
  args: { labels: ["Updated your app", "Tried it on the iPhone"] },
};

export const NewBuildingBlock: Story = {
  args: {
    labels: [
      "Added a new building block",
      "Tried it on the iPhone and Android",
    ],
  },
};
