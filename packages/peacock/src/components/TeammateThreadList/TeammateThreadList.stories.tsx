import type { Meta, StoryObj } from "@storybook/react";
import { TeammateThreadList } from "./TeammateThreadList";

const meta: Meta<typeof TeammateThreadList> = {
  title: "Primitives/TeammateThreadList",
  component: TeammateThreadList,
  tags: ["autodocs"],
  args: {
    threads: [
      {
        id: "t4",
        title:
          "Can you look at the deploy alert in #releases before the 3pm cut?",
        surface: "slack",
        lastMessageLabel: "12m ago",
      },
      {
        id: "t6",
        title: "ENG-412: Checkout button overlaps the footer on iPad",
        surface: "linear",
        lastMessageLabel: "1h ago",
      },
      {
        id: "t5",
        title: "Asked by PR Reviewer: is this flake known?",
        surface: "handoff",
        lastMessageLabel: "1d ago",
      },
      {
        id: "t2",
        title: "Why is the e2e suite flaky on CI?",
        surface: "direct",
        lastMessageLabel: "3d ago",
      },
      { id: "t3", title: "", surface: "direct", lastMessageLabel: "1w ago" },
    ],
    selectedId: "t6",
    onOpen: () => undefined,
    onArchive: () => undefined,
  },
  decorators: [
    (Story) => (
      <div style={{ width: 300 }}>
        <Story />
      </div>
    ),
  ],
};
export default meta;
type Story = StoryObj<typeof TeammateThreadList>;

export const Default: Story = {};

export const Empty: Story = { args: { threads: [] } };

export const Failed: Story = {
  args: {
    selectedId: null,
    threads: [
      {
        id: "t1",
        title: "Why does the iOS job keep timing out?",
        surface: "slack",
        lastMessageLabel: "just now",
        failed: true,
      },
      {
        id: "t2",
        title: "Why is the e2e suite flaky on CI?",
        surface: "direct",
        lastMessageLabel: "3h ago",
      },
    ],
  },
};

export const MonitorOnly: Story = {
  args: { onArchive: undefined },
};
