import type { Meta, StoryObj } from "@storybook/react";
import { ImagePlaceholder } from "./ImagePlaceholder";

const meta: Meta<typeof ImagePlaceholder> = {
  title: "Chat/ImagePlaceholder",
  component: ImagePlaceholder,
  tags: ["autodocs"],
};
export default meta;
type Story = StoryObj<typeof ImagePlaceholder>;

/** A 1170×2532 phone screenshot, capped at 320 px tall. */
export const Loading: Story = {
  args: { status: "loading", width: 1170, height: 2532 },
};

/** A wide browser screenshot. */
export const LoadingWide: Story = {
  args: { status: "loading", width: 1440, height: 900 },
};

/** A computer that doesn't send the size: 80 px tall. */
export const LoadingUnsized: Story = {
  args: { status: "loading" },
};

export const Failed: Story = {
  args: { status: "failed", width: 1440, height: 900, onRetry: () => {} },
};

export const FailedUnsized: Story = {
  args: { status: "failed", onRetry: () => {} },
};

/** An image an agent showed that the computer won't serve: no Retry. */
export const Unavailable: Story = {
  args: { status: "unavailable" },
};

/** A message attachment's 32 px thumbnail: the icon is the Retry button. */
export const CompactStates: Story = {
  render: () => (
    <div style={{ display: "flex", gap: 8 }}>
      <div style={{ width: 32, height: 32 }}>
        <ImagePlaceholder compact status="loading" />
      </div>
      <div style={{ width: 32, height: 32 }}>
        <ImagePlaceholder compact status="failed" onRetry={() => {}} />
      </div>
    </div>
  ),
};
