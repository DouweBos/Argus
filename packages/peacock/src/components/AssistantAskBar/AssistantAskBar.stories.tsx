import type { Meta, StoryObj } from "@storybook/react";
import { useState } from "react";
import { AssistantAskBar } from "./AssistantAskBar";

const meta: Meta<typeof AssistantAskBar> = {
  title: "Chat/AssistantAskBar",
  component: AssistantAskBar,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 560 }}>
        <Story />
      </div>
    ),
  ],
};
export default meta;
type Story = StoryObj<typeof AssistantAskBar>;

export const Default: Story = {
  args: { onAsk: () => {} },
};

export const Disabled: Story = {
  args: { onAsk: () => {}, disabled: true },
};

/** Type and press Return: the question is handed over and the field clears. */
export const Asking: Story = {
  render: () => {
    const [asked, setAsked] = useState<string[]>([]);

    return (
      <div style={{ display: "grid", gap: 12 }}>
        <AssistantAskBar onAsk={(q) => setAsked((a) => [...a, q])} />
        {asked.map((q, i) => (
          <p
            key={i}
            style={{ font: "var(--type-caption)", color: "var(--text-muted)" }}
          >
            Asked: {q}
          </p>
        ))}
      </div>
    );
  },
};
