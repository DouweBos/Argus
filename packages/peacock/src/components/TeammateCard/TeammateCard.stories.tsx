import type { Meta, StoryObj } from "@storybook/react";
import {
  TeammateCard,
  TeammateCardGrid,
  TeammateCardPrompt,
} from "./TeammateCard";

const meta: Meta<typeof TeammateCard> = {
  title: "Primitives/TeammateCard",
  component: TeammateCard,
  tags: ["autodocs"],
  args: {
    name: "CI Fixer",
    handle: "ci-fixer",
    tagline: "Keeps main green: reads failing checks and fixes them.",
    color: "orange",
    avatar: { kind: "symbol", symbol: "wrench" },
    status: "idle",
    message: {
      text: "Fixed the flaky login test in ENGAGE-405 and opened a pull request for review.",
      tone: "plain",
    },
    timeLabel: "2h ago",
    footer: "3 duties · next Wed at 9:00",
    onOpen: () => undefined,
  },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 340 }}>
        <Story />
      </div>
    ),
  ],
};
export default meta;
type Story = StoryObj<typeof TeammateCard>;

export const Idle: Story = {};

export const Working: Story = {
  args: {
    status: "working",
    message: { text: "Working on Nightly flaky sweep", tone: "working" },
    timeLabel: "now",
  },
};

export const Paused: Story = {
  args: { status: "paused", footer: "2 duties · paused" },
};

export const FromSlack: Story = {
  args: {
    message: {
      text: "Can you look at why the deploy to staging keeps timing out after the cache change?",
      tone: "plain",
      surface: "slack",
    },
    timeLabel: "14m ago",
  },
};

export const Failed: Story = {
  args: {
    message: {
      text: "Couldn't finish: You hit your usage limit.",
      tone: "warning",
    },
  },
};

export const UnreadReport: Story = {
  args: { unread: true, footer: "1 duty · on a trigger" },
};

/** No conversation and no tagline. */
export const Quiet: Story = {
  args: {
    name: "Release Notes Writer",
    handle: "release-notes",
    tagline: "",
    color: "teal",
    avatar: { kind: "initials" },
    message: { text: "No conversations yet", tone: "muted" },
    timeLabel: null,
    footer: "No duties",
  },
};

/** No conversation; the tagline says enough. */
export const TaglineOnly: Story = {
  args: { message: null, timeLabel: null, footer: "1 duty · on a trigger" },
};

export const Grid: Story = {
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 1040 }}>
        <Story />
      </div>
    ),
  ],
  render: (args) => (
    <TeammateCardGrid>
      <TeammateCard
        {...args}
        message={{ text: "Working on Nightly flaky sweep", tone: "working" }}
        status="working"
      />
      <TeammateCard {...args} unread />
      <TeammateCard
        {...args}
        avatar={{ kind: "symbol", symbol: "eye" }}
        color="purple"
        footer="1 duty · paused"
        handle="reviewer"
        name="Reviewer"
        status="paused"
        tagline="Reads every pull request before you do."
      />
    </TeammateCardGrid>
  ),
};

export const FirstTeammatePrompt: Story = {
  render: () => (
    <TeammateCardPrompt
      body="A teammate is an agent with a name, a memory and duties of its own."
      title="Add your first teammate"
      onClick={() => undefined}
    />
  ),
};
