import type { Meta, StoryObj } from "@storybook/react";
import { ImageAttachmentStrip } from "./ImageAttachmentStrip";

const meta: Meta<typeof ImageAttachmentStrip> = {
  title: "Primitives/ImageAttachmentStrip",
  component: ImageAttachmentStrip,
  tags: ["autodocs"],
};
export default meta;
type Story = StoryObj<typeof ImageAttachmentStrip>;

const sampleItems = [
  {
    name: "screenshot-1.png",
    previewUrl:
      "https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=96&h=96&fit=crop",
  },
  {
    name: "screenshot-2.png",
    previewUrl:
      "https://images.unsplash.com/photo-1519681393784-d120267933ba?w=96&h=96&fit=crop",
  },
  {
    name: "diagram.jpg",
    previewUrl:
      "https://images.unsplash.com/photo-1441974231531-c6227db76b6e?w=96&h=96&fit=crop",
  },
];

export const Default: Story = {
  args: {
    items: sampleItems,
    onRemove: () => {},
    onPreview: () => {},
  },
};

export const Single: Story = {
  args: {
    items: [sampleItems[0]],
    onRemove: () => {},
  },
};

export const Scrolling: Story = {
  args: {
    items: [...sampleItems, ...sampleItems, ...sampleItems],
    scroll: true,
    onRemove: () => {},
    onPreview: () => {},
  },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 240 }}>
        <Story />
      </div>
    ),
  ],
};

/** The composer's strip: a click edits the image, an edited one shows its mark count. */
export const Editable: Story = {
  args: {
    items: [{ ...sampleItems[0], markCount: 3 }, sampleItems[1]],
    previewLabel: "Edit Image",
    menuItems: () => [{ label: "Edit Image", onClick: () => {} }],
    onRemove: () => {},
    onPreview: () => {},
  },
};

const sampleFiles = [
  {
    name: "checkout-bug.mp4",
    size: 4_800_000,
    video: true,
    posterUrl:
      "https://images.unsplash.com/photo-1519681393784-d120267933ba?w=96&h=96&fit=crop",
    duration: 7,
  },
  { name: "design-review.pdf", size: 3_400_000 },
  { name: "fixtures.json", size: 12_345, uploading: true },
  { name: "screen-recording.mov", size: 7_200_000, video: true },
];

/** Images first, then files: a video with its frame, a file, one uploading, a video without a frame. */
export const WithFiles: Story = {
  args: {
    items: [{ ...sampleItems[0], markCount: 2 }],
    files: sampleFiles,
    previewLabel: "Edit Image",
    scroll: true,
    onRemove: () => {},
    onPreview: () => {},
    onRemoveFile: () => {},
    onOpenFile: () => {},
  },
};

/** Files only. */
export const FilesOnly: Story = {
  args: {
    items: [],
    files: sampleFiles.slice(1, 3),
    scroll: true,
    onRemove: () => {},
    onRemoveFile: () => {},
  },
};

/** More than fits: the strip scrolls sideways. */
export const MixedOverflow: Story = {
  args: {
    items: sampleItems,
    files: [...sampleFiles, ...sampleFiles],
    previewLabel: "Edit Image",
    scroll: true,
    onRemove: () => {},
    onPreview: () => {},
    onRemoveFile: () => {},
    onOpenFile: () => {},
  },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 420 }}>
        <Story />
      </div>
    ),
  ],
};
