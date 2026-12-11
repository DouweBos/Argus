import type { Meta, StoryObj } from "@storybook/react";
import { DeletePathsDialog } from "./DeletePathsDialog";

const meta: Meta<typeof DeletePathsDialog> = {
  title: "Automations/DeletePathsDialog",
  component: DeletePathsDialog,
  parameters: { layout: "fullscreen" },
  args: {
    confirmLabel: "Delete caches",
    onCancel: () => undefined,
    onConfirm: () => undefined,
  },
};
export default meta;
type Story = StoryObj<typeof DeletePathsDialog>;

const entries = [
  { path: "~/Library/Developer/Xcode/DerivedData", bytes: 35_712_000_000 },
  { path: "~/Library/Caches/pnpm", bytes: 4_210_000_000 },
  {
    path: "~/Library/Developer/CoreSimulator/Caches/dyld/24A335/com.apple.CoreSimulator.SimRuntime.iOS-18-0",
    bytes: 812_000_000,
  },
  { path: "~/.gradle/caches/build-cache-1", bytes: null },
  { path: "~/Downloads/Xcode_16.1.xip", bytes: 3_090_000_000 },
];

export const Measuring: Story = { args: { preview: null } };

export const Ready: Story = {
  args: {
    preview: {
      entries,
      total_bytes: 43_824_000_000,
      refusals: [],
    },
  },
};

export const Deleting: Story = {
  args: { ...Ready.args, deleting: true },
};

export const Refused: Story = {
  args: {
    preview: {
      entries: [...entries, { path: "~/Documents", bytes: 92_000_000_000 }],
      total_bytes: 135_824_000_000,
      refusals: [
        { path: "~/Documents", reason: "it is a protected folder" },
        { path: "", reason: "the proposal lists more than 50 paths" },
      ],
    },
  },
};

export const Failed: Story = {
  args: {
    ...Ready.args,
    error: "Couldn't delete ~/Library/Caches/pnpm: EACCES",
  },
};
