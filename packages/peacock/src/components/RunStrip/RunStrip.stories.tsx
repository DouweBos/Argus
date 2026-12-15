import type { RemoteAutomationRunStatus } from "@argus/remote-protocol";
import type { Meta, StoryObj } from "@storybook/react";
import { RunStrip, type RunStripBarView } from "./RunStrip";

const OUTCOMES: Partial<Record<RemoteAutomationRunStatus, string>> = {
  failed: "Failed: out of credits",
  skipped: "Skipped: no new issues",
};

function bars(statuses: RemoteAutomationRunStatus[]): RunStripBarView[] {
  return statuses.map((status, i) => ({
    id: `r${i}`,
    status,
    height: status === "skipped" ? 0.15 : 0.3 + ((i * 37) % 70) / 100,
    time: `Nov ${i + 1}, 09:00`,
    outcome: OUTCOMES[status] ?? "3 proposals",
    duration: "2m 34s",
    cost: status === "skipped" ? "—" : "$0.42",
  }));
}

const THIRTY: RemoteAutomationRunStatus[] = Array.from(
  { length: 30 },
  (_, i) => {
    if (i === 7 || i === 19) {
      return "failed";
    }

    return i === 12 || i === 25 ? "skipped" : "succeeded";
  },
);

const meta: Meta<typeof RunStrip> = {
  title: "Automations/RunStrip",
  component: RunStrip,
  tags: ["autodocs"],
  args: { onOpen: () => undefined },
};
export default meta;
type Story = StoryObj<typeof RunStrip>;

export const LastThirty: Story = {
  args: {
    bars: bars(THIRTY),
    summary: "26 succeeded · 2 failed · 2 skipped · $12.40",
  },
};

/** The newest bar pulses while it runs. */
export const Running: Story = {
  args: {
    bars: bars([...THIRTY.slice(1), "running"]),
    summary: "25 succeeded · 2 failed · 2 skipped · 1 running · $12.18",
  },
};

export const Failing: Story = {
  args: {
    bars: bars(["succeeded", "failed", "failed", "cancelled", "failed"]),
    summary: "1 succeeded · 3 failed · 1 cancelled · $1.20",
  },
};

export const MostlySkipped: Story = {
  args: {
    bars: bars(["skipped", "skipped", "succeeded", "skipped", "skipped"]),
    summary: "1 succeeded · 4 skipped · $0.42",
  },
};
