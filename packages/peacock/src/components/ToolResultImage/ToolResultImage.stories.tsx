import type { Meta, StoryObj } from "@storybook/react";
import { ToolResultImage } from "./ToolResultImage";

const meta: Meta<typeof ToolResultImage> = {
  title: "Chat/ToolResultImage",
  component: ToolResultImage,
  tags: ["autodocs"],
};
export default meta;
type Story = StoryObj<typeof ToolResultImage>;

const SAMPLE =
  "data:image/svg+xml;base64," +
  btoa(
    '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="140"><rect width="240" height="140" fill="#4f46e5"/><text x="50%" y="50%" fill="white" text-anchor="middle" font-family="sans-serif">screenshot</text></svg>',
  );

export const Default: Story = {
  args: { src: SAMPLE, alt: "screenshot" },
};

/** Loaded: the image, opening the lightbox on click. */
export const Loaded: Story = {
  args: { src: SAMPLE, alt: "screenshot", width: 240, height: 140 },
};

/** Fetching: the frame at the image's size with a spinner. */
export const Loading: Story = {
  args: { status: "loading", width: 240, height: 140 },
};

/** Fetching an image whose size the computer didn't send. */
export const LoadingUnsized: Story = {
  args: { status: "loading" },
};

/** The fetch failed: same frame, a warning and Retry. */
export const Failed: Story = {
  args: { status: "failed", width: 1440, height: 900, onRetry: () => {} },
};
