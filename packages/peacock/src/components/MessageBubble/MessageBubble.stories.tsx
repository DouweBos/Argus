import type { Meta, StoryObj } from "@storybook/react";
import { MessageQuote } from "../MessageQuote/MessageQuote";
import { MessageHeader } from "../MessageTime/MessageTime";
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

const THUMB =
  "data:image/svg+xml;base64," +
  btoa(
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#0ea5e9"/></svg>',
  );

/** Attachments fetched on demand: loaded, loading and failed (its icon retries). */
export const UserAttachmentStates: Story = {
  args: {
    role: "user",
    timestamp: Date.parse("2026-07-12T10:00:00Z"),
    textBlocks: ["Here are the screenshots"],
    images: [
      { src: THUMB, alt: "Attachment 1" },
      { status: "loading", alt: "Attachment 2" },
      { status: "failed", alt: "Attachment 3", onRetry: () => {} },
    ],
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

const runStart = Date.parse("2026-12-14T15:44:00Z");

/** The first message of a run: its sender and time above it. */
export const RunHeader: Story = {
  args: {
    role: "assistant",
    timestamp: runStart,
    header: <MessageHeader sender="Claude Code" timestamp={runStart} />,
    textBlocks: [
      "The snapshot test is flaky; I pinned the font and re-ran it.",
    ],
  },
};

/** Your own run's first message: the header sits over the trailing bubble. */
export const UserRunHeader: Story = {
  args: {
    role: "user",
    timestamp: runStart,
    header: (
      <MessageHeader align="trailing" sender="You" timestamp={runStart} />
    ),
    textBlocks: ["Can you look at why the nightly build failed?"],
  },
};

/** A later message in the run: hover it for its time in the leading gutter, hover the time for the full date. */
export const Continuation: Story = {
  args: {
    role: "assistant",
    continuation: true,
    timestamp: runStart + 3 * 60_000,
    textBlocks: ["It passes now. Want me to open a PR?"],
  },
};

/** A run: a header, then continuations whose time shows on hover. */
export const Run: Story = {
  render: () => (
    <>
      <MessageBubble
        role="assistant"
        timestamp={runStart}
        header={<MessageHeader sender="Claude Code" timestamp={runStart} />}
        textBlocks={[
          "The snapshot test is flaky; I pinned the font and re-ran it.",
        ]}
      />
      <MessageBubble
        role="assistant"
        continuation
        timestamp={runStart + 3 * 60_000}
        textBlocks={["It passes now. Want me to open a PR?"]}
      />
    </>
  ),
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
