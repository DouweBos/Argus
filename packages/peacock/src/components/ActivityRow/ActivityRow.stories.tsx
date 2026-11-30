import type { Meta, StoryObj } from "@storybook/react";
import { useEffect, useState } from "react";
import { ActivityRow } from "./ActivityRow";

const meta: Meta<typeof ActivityRow> = {
  title: "Components/ActivityRow",
  component: ActivityRow,
  parameters: { layout: "padded" },
};

export default meta;

type Story = StoryObj<typeof ActivityRow>;

const REASONING =
  "The failing test mocks the transport before the store is created, so the subscription never sees it. " +
  "Moving the mock into beforeEach should fix the order. I should also check whether the reconnect path " +
  "resubscribes the agent, because the same race would show up there. The cursor is reset on a host switch, " +
  "which means the first delta after reconnecting always refetches the page.";

export const Working: Story = {
  args: { label: "Crystallizing" },
};

export const UsingATool: Story = {
  args: { label: "Editing main.ts" },
};

export const Blocked: Story = {
  args: { label: "Waiting for permission", state: "blocked" },
};

/** A short thought sits under the verb unfaded. */
export const ThinkingShort: Story = {
  args: {
    label: "Pondering",
    thinking: "The user wants the sidebar narrower on phones.",
  },
};

/** A long one shows only its newest lines, the top edge faded. */
export const ThinkingLong: Story = {
  args: { label: "Pondering", thinking: REASONING },
};

function Streaming() {
  const [length, setLength] = useState(0);
  useEffect(() => {
    const id = setInterval(
      () => setLength((n) => (n >= REASONING.length ? 0 : n + 12)),
      50,
    );

    return () => clearInterval(id);
  }, []);

  return (
    <ActivityRow label="Pondering" thinking={REASONING.slice(0, length)} />
  );
}

/** Batches arriving at 20 Hz, as they do from the computer. */
export const ThinkingStreaming: Story = {
  render: () => <Streaming />,
};
