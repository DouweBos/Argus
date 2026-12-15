import { automationSentence } from "@argus/client-core";
import type { Meta, StoryObj } from "@storybook/react";
import { FIXTURE_DETAIL } from "../AutomationFields/fixtures";
import { AutomationSentence } from "./AutomationSentence";

const sourceLabel = () => "GitHub issues";

const meta: Meta<typeof AutomationSentence> = {
  title: "Automations/AutomationSentence",
  component: AutomationSentence,
  tags: ["autodocs"],
};
export default meta;
type Story = StoryObj<typeof AutomationSentence>;

/** The trigger, projects, sources and autonomy each open their page. */
export const Scheduled: Story = {
  args: {
    parts: automationSentence(
      {
        ...FIXTURE_DETAIL,
        repo_roots: ["/src/Argus", "/src/conductor"],
        autonomy: "propose",
      },
      { sourceLabel },
    ),
    onOpenPage: () => undefined,
  },
};

export const OnASignal: Story = {
  args: {
    parts: automationSentence(
      {
        ...FIXTURE_DETAIL,
        trigger_kind: "signal",
        signal: {
          on: ["assigned"],
          labels: [],
          fire: "each",
          max_runs_per_hour: 4,
        },
        source_ids: [],
      },
      { sourceLabel },
    ),
    onOpenPage: () => undefined,
  },
};

/** The never-run card's future tense. */
export const FirstRun: Story = {
  args: {
    parts: automationSentence(FIXTURE_DETAIL, {
      tense: "firstRun",
      sourceLabel,
    }),
    onOpenPage: () => undefined,
  },
};

/** Without a way to open pages, the sentence is plain text. */
export const ReadOnly: Story = {
  args: { parts: automationSentence(FIXTURE_DETAIL, { sourceLabel }) },
};
