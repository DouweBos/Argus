import type { Meta, StoryObj } from "@storybook/react";
import { MessageBubble } from "../MessageBubble/MessageBubble";
import { DayDivider } from "./DayDivider";

const meta: Meta<typeof DayDivider> = {
  title: "Transcript/DayDivider",
  component: DayDivider,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
};
export default meta;
type Story = StoryObj<typeof DayDivider>;

export const Today: Story = { args: { label: "Today" } };

export const Yesterday: Story = { args: { label: "Yesterday" } };

export const EarlierThisYear: Story = {
  args: { label: "Saturday, December 5" },
};

export const LastYear: Story = {
  args: { label: "Wednesday, October 22, 2025" },
};

const days = [
  { label: "Saturday, December 5", at: Date.UTC(2026, 11, 5, 14) },
  { label: "Yesterday", at: Date.UTC(2026, 11, 13, 9) },
  { label: "Today", at: Date.UTC(2026, 11, 14, 8) },
];

function StickyDays({ hidePinned }: { hidePinned?: boolean }) {
  return (
    <div
      style={{
        height: 320,
        overflowY: "auto",
        border: "1px solid var(--border)",
      }}
    >
      {days.map((day) => (
        <DayDivider key={day.label} label={day.label} hidePinned={hidePinned}>
          {[0, 1, 2].map((i) => (
            <MessageBubble
              key={i}
              role={i % 2 === 0 ? "user" : "assistant"}
              timestamp={day.at + i * 60_000}
              textBlocks={[
                i % 2 === 0
                  ? "Can you look at why the nightly build failed?"
                  : "The build failed on a flaky snapshot test. I re-ran it and it passes; I also pinned the font so the snapshot stops drifting.",
              ]}
            />
          ))}
        </DayDivider>
      ))}
    </div>
  );
}

/** Scroll it: each day's label pins to the top until the next day pushes it away. */
export const Sticky: Story = { render: () => <StickyDays /> };

/** As when nobody is scrolling: a pinned label fades out, the inline ones stay. */
export const PinnedHidden: Story = { render: () => <StickyDays hidePinned /> };
