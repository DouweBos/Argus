import type { Meta, StoryObj } from "@storybook/react";
import { useState } from "react";
import { SettingsChangeCard } from "./SettingsChangeCard";

const meta: Meta<typeof SettingsChangeCard> = {
  title: "Chat/SettingsChangeCard",
  component: SettingsChangeCard,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 420 }}>
        <Story />
      </div>
    ),
  ],
};
export default meta;
type Story = StoryObj<typeof SettingsChangeCard>;

const noop = () => {};
const THEME = [
  { key: "theme", label: "Theme", before: "Dark", after: "Light" },
];

export const Changed: Story = {
  args: { scopeTitle: "Settings", rows: THEME, onUndo: noop },
};

export const Undoing: Story = {
  args: { scopeTitle: "Settings", rows: THEME, onUndo: noop, undoing: true },
};

export const Undone: Story = {
  args: { scopeTitle: "Settings", rows: THEME, undone: true },
};

/** The computer restarted since: the change shows, but can't be undone. */
export const NoLongerUndoable: Story = {
  args: { scopeTitle: "Settings", rows: THEME },
};

export const MultipleRows: Story = {
  args: {
    scopeTitle: "Project Settings",
    onUndo: noop,
    rows: [
      {
        key: "setup_command",
        label: "Setup command",
        before: "Empty",
        after: "pnpm install",
      },
      { key: "auto_run", label: "Auto run", before: "Off", after: "On" },
      {
        key: "mcp_servers",
        label: "MCP servers",
        before: "1 item",
        after: "3 items",
      },
      {
        key: "browser_url",
        label: "Browser URL",
        before: "Default",
        after: "http://localhost:5173/dashboard/overview?tab=activity",
      },
    ],
  },
};

export const Interactive: Story = {
  render: () => {
    const [undone, setUndone] = useState(false);

    return (
      <SettingsChangeCard
        rows={THEME}
        scopeTitle="Settings"
        undone={undone}
        onUndo={() => setUndone(true)}
      />
    );
  },
};
