import { automationSentence, automationWaitFor } from "@argus/client-core";
import type { Meta, StoryObj } from "@storybook/react";
import { FIXTURE_DETAIL } from "../AutomationFields/fixtures";
import { AutomationSentence } from "../AutomationSentence/AutomationSentence";
import { AutomationFirstRunCard } from "./AutomationFirstRunCard";

const SIGNAL = {
  ...FIXTURE_DETAIL,
  trigger_kind: "signal" as const,
  signal: {
    on: ["review_requested" as const],
    labels: [],
    fire: "each" as const,
    max_runs_per_hour: 4,
  },
};

const meta: Meta<typeof AutomationFirstRunCard> = {
  title: "Automations/AutomationFirstRunCard",
  component: AutomationFirstRunCard,
  tags: ["autodocs"],
};
export default meta;
type Story = StoryObj<typeof AutomationFirstRunCard>;

export const NeverRun: Story = {
  args: {
    sentence: (
      <AutomationSentence
        parts={automationSentence(SIGNAL, {
          tense: "firstRun",
          sourceLabel: () => "GitHub pull requests",
        })}
        onOpenPage={() => undefined}
      />
    ),
    waitFor: automationWaitFor(SIGNAL),
    onRunNow: () => undefined,
  },
};

export const Starting: Story = {
  args: { ...NeverRun.args, starting: true },
};

/** A manual automation has nothing to wait for. */
export const Manual: Story = {
  args: { ...NeverRun.args, waitFor: null },
};
