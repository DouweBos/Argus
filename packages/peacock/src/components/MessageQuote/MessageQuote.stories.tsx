import type { Meta, StoryObj } from "@storybook/react";
import { MessageQuote } from "./MessageQuote";

const meta: Meta<typeof MessageQuote> = {
  title: "Transcript/MessageQuote",
  component: MessageQuote,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
};
export default meta;
type Story = StoryObj<typeof MessageQuote>;

const noop = () => {};

const LONG =
  "I moved the session list into its own store so the sidebar and the palette share one source of truth. The old selectors still work, but they now read from the store, and the migration keeps every pinned session where it was.";

export const AgentQuote: Story = {
  args: { role: "assistant", text: "The build fails on the iOS target only." },
};

export const OwnQuote: Story = {
  args: { role: "user", text: "Can you make the header sticky?" },
};

export const Clipped: Story = {
  args: { role: "assistant", text: LONG, onActivate: noop },
};

export const ComposerChip: Story = {
  args: { role: "assistant", text: LONG, onDismiss: noop },
};
