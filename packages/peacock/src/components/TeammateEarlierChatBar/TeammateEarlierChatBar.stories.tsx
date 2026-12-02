import type { Meta, StoryObj } from "@storybook/react";
import { TeammateEarlierChatBar } from "./TeammateEarlierChatBar";

const meta: Meta<typeof TeammateEarlierChatBar> = {
  title: "Primitives/TeammateEarlierChatBar",
  component: TeammateEarlierChatBar,
  tags: ["autodocs"],
  args: { onShow: () => undefined },
  decorators: [
    (Story) => (
      <div style={{ width: 520 }}>
        <Story />
      </div>
    ),
  ],
};
export default meta;
type Story = StoryObj<typeof TeammateEarlierChatBar>;

export const Default: Story = {};
