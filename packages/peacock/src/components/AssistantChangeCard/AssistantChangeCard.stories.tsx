import type { Meta, StoryObj } from "@storybook/react";
import { useState } from "react";
import { AssistantChangeCard } from "./AssistantChangeCard";

const meta: Meta<typeof AssistantChangeCard> = {
  title: "Chat/AssistantChangeCard",
  component: AssistantChangeCard,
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
type Story = StoryObj<typeof AssistantChangeCard>;

const noop = () => {};
const THEME = [
  { key: "theme", label: "Theme", before: "Dark", after: "Light" },
];

export const Changed: Story = {
  args: { kind: "setting", title: "Settings", rows: THEME, onUndo: noop },
};

export const Undoing: Story = {
  args: {
    kind: "setting",
    title: "Settings",
    rows: THEME,
    onUndo: noop,
    undoing: true,
  },
};

export const Undone: Story = {
  args: { kind: "setting", title: "Settings", rows: THEME, undone: true },
};

/** The computer restarted since: the change shows, but can't be undone. */
export const NoLongerUndoable: Story = {
  args: { kind: "setting", title: "Settings", rows: THEME },
};

export const AutomationPaused: Story = {
  args: {
    kind: "automation",
    title: "Paused automation",
    subject: "Nightly triage",
    onUndo: noop,
    rows: [{ key: "enabled", label: "Enabled", before: "On", after: "Off" }],
  },
};

/** A create lists the new automation's fields with nothing before them. */
export const AutomationCreated: Story = {
  args: {
    kind: "automation",
    title: "Created automation",
    subject: "Weekly dependency report for the web client and the host core",
    onUndo: noop,
    rows: [
      { key: "schedule", label: "Schedule", after: "Mondays at 09:00" },
      { key: "project", label: "Project", after: "Argus" },
    ],
  },
};

export const MovedToTeammate: Story = {
  args: {
    kind: "automation",
    title: "Moved to a teammate",
    subject: "Release notes",
    onUndo: noop,
    rows: [
      { key: "teammate", label: "Teammate", before: "None", after: "Ada" },
    ],
  },
};

export const DeletedAndUndone: Story = {
  args: {
    kind: "automation",
    title: "Deleted automation",
    subject: "Nightly triage",
    undone: true,
    rows: [],
  },
};

export const TeammateJobAdded: Story = {
  args: {
    kind: "teammate",
    title: "Added a job",
    subject: "Ada",
    onUndo: noop,
    rows: [{ key: "job", label: "Job", after: "Release notes" }],
  },
};

/** Rewritten prose reads as one word, never the text itself. */
export const BlueprintRevised: Story = {
  args: {
    kind: "blueprint",
    title: "Edited blueprint",
    subject: "Mac app",
    onUndo: noop,
    rows: [{ key: "instructions", label: "Instructions", after: "Rewritten" }],
  },
};

/** A widget the Assistant built; the web shows its fields, not a preview. */
export const WidgetCreated: Story = {
  args: {
    kind: "widget",
    title: "Created widget",
    subject: "PRs to review",
    onUndo: noop,
    rows: [
      {
        key: "source",
        label: "Source",
        after: "gh pr list --json title (in argus)",
      },
      { key: "refresh", label: "Refresh", after: "Every 15 min" },
      { key: "sizes", label: "Sizes", after: "Small, Medium" },
    ],
  },
};

/** Starting a run can't be taken back, so there is no Undo. */
export const RunStarted: Story = {
  args: {
    kind: "automation",
    title: "Started a run",
    subject: "Nightly triage",
    rows: [],
  },
};

export const MultipleRows: Story = {
  args: {
    kind: "setting",
    title: "Project Settings",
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

/** A teammate's change to itself: one line in its conversation, with Undo. */
export const SelfChangeLine: Story = {
  args: {
    kind: "teammate",
    title: "Followed",
    subject: "Feedback Watcher",
    line: "Now following #checkout-feedback until 29 Dec",
    rows: [],
    onUndo: noop,
  },
};

export const SelfChangeLineUndone: Story = {
  args: {
    kind: "teammate",
    title: "Followed",
    subject: "Feedback Watcher",
    line: "Now following #checkout-feedback until 29 Dec",
    rows: [],
    undone: true,
  },
};

/** A follow offers to look back over what already happened. */
export const FollowLineCatchUp: Story = {
  args: {
    kind: "teammate",
    title: "Followed",
    subject: "Feedback Watcher",
    line: "Now following #checkout-feedback until 29 Dec",
    rows: [],
    onUndo: noop,
    onCatchUp: noop,
  },
};

/** Once its run starts, Catch up turns into a link to it. */
export const FollowLineCaughtUp: Story = {
  args: {
    kind: "teammate",
    title: "Followed",
    subject: "Feedback Watcher",
    line: "Now following #checkout-feedback until 29 Dec",
    rows: [],
    onUndo: noop,
    onViewRun: noop,
  },
};

/** The Assistant follows for a teammate: the card carries Catch up next to Undo. */
export const FollowCardCatchUp: Story = {
  args: {
    kind: "teammate",
    title: "Followed",
    subject: "Feedback Watcher",
    rows: [
      { key: "following", label: "Following", after: "New checkout flow" },
    ],
    onUndo: noop,
    onCatchUp: noop,
  },
};

/** Undo flips the line to "Undone". */
export const SelfChangeLineInteractive: Story = {
  render: () => {
    const [undone, setUndone] = useState(false);

    return (
      <AssistantChangeCard
        kind="teammate"
        line="Stopped following New checkout flow and 2 linked"
        rows={[]}
        title="Stopped following"
        undone={undone}
        onUndo={() => setUndone(true)}
      />
    );
  },
};

export const Interactive: Story = {
  render: () => {
    const [undone, setUndone] = useState(false);

    return (
      <AssistantChangeCard
        kind="setting"
        rows={THEME}
        title="Settings"
        undone={undone}
        onUndo={() => setUndone(true)}
      />
    );
  },
};
