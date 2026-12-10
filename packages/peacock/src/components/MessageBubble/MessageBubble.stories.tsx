import type { Meta, StoryObj } from "@storybook/react";
import { MessageQuote } from "../MessageQuote/MessageQuote";
import { TeammateThreadReplies } from "../TeammateThreadReplies/TeammateThreadReplies";
import { MessageBubble } from "./MessageBubble";

const meta: Meta<typeof MessageBubble> = {
  title: "Chat/MessageBubble",
  component: MessageBubble,
  tags: ["autodocs"],
};
export default meta;
type Story = StoryObj<typeof MessageBubble>;

export const User: Story = {
  args: {
    role: "user",
    timestamp: Date.parse("2026-07-12T10:00:00Z"),
    textBlocks: ["Can you migrate the chat into Peacock?"],
  },
};

/** A reply to an earlier message, its quote above the bubble. */
export const UserReply: Story = {
  args: {
    role: "user",
    timestamp: Date.parse("2026-07-12T10:01:00Z"),
    quote: (
      <MessageQuote
        role="assistant"
        text="I moved the session list into its own store so the sidebar and the palette share one source of truth."
      />
    ),
    textBlocks: ["Does the palette still sort by recent?"],
  },
};

/** A message a huddle guest sent, attributed so the room knows who spoke. */
export const UserFromGuest: Story = {
  args: {
    role: "user",
    author: "Sam Rivera",
    timestamp: Date.parse("2026-07-12T10:00:30Z"),
    textBlocks: ["Try tapping the second tab — it crashes for me."],
  },
};

/** A Slack thread's first message in a teammate's conversation, its replies under it. */
export const ThreadAnchor: Story = {
  args: {
    role: "user",
    author: "Sam Rivera",
    timestamp: Date.parse("2026-07-12T10:02:00Z"),
    textBlocks: [
      "Can you look at the deploy alert in #releases before the 3pm cut?",
    ],
    footer: (
      <TeammateThreadReplies
        label="3 replies · last reply 2m ago"
        surface="slack"
        unread
        onOpen={() => undefined}
      />
    ),
  },
};

export const Assistant: Story = {
  args: {
    role: "assistant",
    timestamp: Date.parse("2026-07-12T10:01:00Z"),
    textBlocks: ["On it — here's the **plan** with a `code` snippet."],
  },
};

export const System: Story = {
  args: { role: "system", textBlocks: ["API retry 1/3 — retrying in 2s"] },
};

export const SystemWarning: Story = {
  args: {
    role: "system",
    tone: "warning",
    textBlocks: ["Unrecognized model", "Model: callstack/Apex"],
  },
};

export const SystemError: Story = {
  args: {
    role: "system",
    tone: "error",
    textBlocks: ["Agent process exited with code 1"],
  },
};

export const Mcp: Story = {
  args: {
    role: "system",
    mcp: { label: "argus → spawn_agent" },
    textBlocks: ["Spawned a sub-agent to investigate the failing test."],
  },
};
