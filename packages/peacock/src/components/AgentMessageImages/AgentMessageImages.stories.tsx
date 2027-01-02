import type { Meta, StoryObj } from "@storybook/react";
import { AgentMessageImages } from "./AgentMessageImages";

const meta: Meta<typeof AgentMessageImages> = {
  title: "Chat/AgentMessageImages",
  component: AgentMessageImages,
  tags: ["autodocs"],
};
export default meta;
type Story = StoryObj<typeof AgentMessageImages>;

const shot = (label: string, w = 240, h = 140) =>
  "data:image/svg+xml;base64," +
  btoa(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#4f46e5"/><text x="50%" y="50%" fill="white" text-anchor="middle" font-family="sans-serif">${label}</text></svg>`,
  );

/** One image an agent showed, loaded; clicking opens the viewer. */
export const Loaded: Story = {
  args: {
    images: [
      {
        alt: "Home screen",
        src: shot("home screen"),
        status: "loaded",
        onActivate: () => {},
      },
    ],
  },
};

/** Several on one line wrap at the message's width. */
export const Several: Story = {
  args: {
    images: [
      { alt: "Before", src: shot("before"), status: "loaded" },
      { alt: "After", src: shot("after"), status: "loaded" },
      { alt: "Portrait", src: shot("portrait", 120, 220), status: "loaded" },
    ],
  },
};

export const Loading: Story = {
  args: { images: [{ alt: "Home screen", status: "loading" }] },
};

/** The fetch failed on this side: Retry. */
export const Failed: Story = {
  args: {
    images: [{ alt: "Home screen", status: "failed", onRetry: () => {} }],
  },
};

/** The computer won't serve the path: no Retry. */
export const Unavailable: Story = {
  args: { images: [{ alt: "Secret", status: "unavailable" }] },
};
