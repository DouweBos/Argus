import type { Meta, StoryObj } from "@storybook/react";
import { Markdown } from "../Markdown/Markdown";
import { PullRequestReviewBar, ReviewGuideStopCard } from "./PullRequestGuide";

const meta: Meta<typeof ReviewGuideStopCard> = {
  title: "Components/PullRequestGuide",
  component: ReviewGuideStopCard,
  parameters: { layout: "padded" },
};
export default meta;
type Story = StoryObj<typeof ReviewGuideStopCard>;

export const Stop: Story = {
  render: () => (
    <ReviewGuideStopCard
      index={1}
      title="The Home row reads the watch history"
      summary={
        <Markdown text="`Row` now filters hidden items before rendering." />
      }
      flags={[
        {
          location: "src/home/Row.tsx:42",
          note: "Runs on every tick; is the filter memoized?",
        },
      ]}
      answers={[
        {
          question: "Why filter here and not in the store?",
          answer: (
            <Markdown text="The store is shared with the TV app, which shows hidden items." />
          ),
        },
      ]}
      onAsk={() => {}}
    />
  ),
};

export const MechanicalAsking: Story = {
  render: () => (
    <ReviewGuideStopCard
      index={4}
      title="Renames and snapshots"
      mechanical
      summary={<Markdown text="Generated snapshots and one rename." />}
      onAsk={() => {}}
      asking
    />
  ),
};

export const ReviewBar: Story = {
  render: () => (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <PullRequestReviewBar comments={0} files={0} onFinish={() => {}} />
      <PullRequestReviewBar
        comments={3}
        files={2}
        onDiscard={() => {}}
        onFinish={() => {}}
      />
    </div>
  ),
};
