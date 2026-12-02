import type { Meta, StoryObj } from "@storybook/react";
import { TeammateThreadPanel } from "./TeammateThreadPanel";

const meta: Meta<typeof TeammateThreadPanel> = {
  title: "Primitives/TeammateThreadPanel",
  component: TeammateThreadPanel,
  tags: ["autodocs"],
  args: {
    surface: "slack",
    title: "Can you look at the deploy alert in #releases before the 3pm cut?",
    onArchive: () => undefined,
    onClose: () => undefined,
    children: (
      <p style={{ padding: 12, color: "var(--text-secondary)" }}>
        The thread's transcript and composer go here.
      </p>
    ),
  },
  decorators: [
    (Story) => (
      <div
        style={{ width: 400, height: 320, border: "1px solid var(--border)" }}
      >
        <Story />
      </div>
    ),
  ],
};
export default meta;
type Story = StoryObj<typeof TeammateThreadPanel>;

export const Slack: Story = {};

export const Linear: Story = {
  args: {
    surface: "linear",
    title: "ENG-412: Checkout button overlaps the footer on iPad",
  },
};

export const EarlierChat: Story = {
  args: { surface: "direct", title: "Why is the e2e suite flaky on CI?" },
};

export const Loading: Story = { args: { surface: null, title: "" } };

export const MonitorOnly: Story = { args: { onArchive: undefined } };
