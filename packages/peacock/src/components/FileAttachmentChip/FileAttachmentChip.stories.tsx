import type { Meta, StoryObj } from "@storybook/react";
import { FileAttachmentChip, VideoAttachmentThumb } from "./FileAttachmentChip";

const meta: Meta<typeof FileAttachmentChip> = {
  title: "Primitives/FileAttachmentChip",
  component: FileAttachmentChip,
  tags: ["autodocs"],
  args: { onRemove: () => {} },
};
export default meta;
type Story = StoryObj<typeof FileAttachmentChip>;

const frame =
  "https://images.unsplash.com/photo-1519681393784-d120267933ba?w=96&h=96&fit=crop";

export const File: Story = {
  args: { name: "design-review.pdf", size: 3_400_000 },
};

/** Still reaching the session's machine. */
export const Uploading: Story = {
  args: { name: "fixtures.json", size: 12_345, uploading: true },
};

/** Middle-truncated, so the extension stays readable. */
export const LongName: Story = {
  args: {
    name: "quarterly-report-2026-final-version-reviewed.xlsx",
    size: 845_000,
  },
};

export const NoExtension: Story = {
  args: { name: "Makefile", size: 2_048 },
};

/** A video whose first frame couldn't be read. */
export const VideoWithoutFrame: Story = {
  args: { name: "screen-recording.mov", size: 7_200_000, video: true },
};

/** A video with its first frame: click plays it. */
export const Video: StoryObj<typeof VideoAttachmentThumb> = {
  render: () => (
    <div style={{ display: "flex", gap: 6 }}>
      <VideoAttachmentThumb
        duration={7}
        name="checkout-bug.mp4"
        posterUrl={frame}
        onOpen={() => {}}
        onRemove={() => {}}
      />
      <VideoAttachmentThumb
        duration={83}
        name="walkthrough.mov"
        posterUrl={frame}
        onOpen={() => {}}
        onRemove={() => {}}
      />
      <VideoAttachmentThumb
        duration={3723}
        name="session.m4v"
        posterUrl={frame}
        onOpen={() => {}}
        onRemove={() => {}}
      />
    </div>
  ),
};
