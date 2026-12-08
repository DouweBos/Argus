import type { Meta, StoryObj } from "@storybook/react";
import { MessageBubble } from "../MessageBubble/MessageBubble";
import { TeammateThreadPanel } from "../TeammateThreadPanel/TeammateThreadPanel";
import { TeammateSlackPost } from "./TeammateSlackPost";

const noop = () => undefined;

const meta: Meta<typeof TeammateSlackPost> = {
  title: "Primitives/TeammateSlackPost",
  component: TeammateSlackPost,
  tags: ["autodocs"],
  args: {
    text: "The alert is a flaky health check on `api-2`. I restarted it and the deploy is green again.",
    timestamp: Date.parse("2026-07-12T10:04:00Z"),
    onEdit: noop,
    onDelete: noop,
  },
};
export default meta;
type Story = StoryObj<typeof TeammateSlackPost>;

export const Posted: Story = {};

export const Edited: Story = { args: { edited: true } };

export const MonitorOnly: Story = {
  args: { onEdit: undefined, onDelete: undefined },
};

export const Editing: Story = {
  args: { edit: { busy: false, error: null, onSave: noop, onCancel: noop } },
};

export const EditFailed: Story = {
  args: {
    edit: {
      busy: false,
      error: "Slack won't let the bot edit a message this old.",
      onSave: noop,
      onCancel: noop,
    },
  },
};

/** A Slack thread's pane: the question, the teammate's replies as posted, one of them edited. */
export const InThreadPane: Story = {
  render: () => (
    <div style={{ width: 420, height: 520, border: "1px solid var(--border)" }}>
      <TeammateThreadPanel
        surface="slack"
        title="Can you look at the deploy alert in #releases before the 3pm cut?"
        onArchive={noop}
        onClose={noop}
      >
        <MessageBubble
          author="Sam Rivera"
          role="user"
          textBlocks={[
            "Can you look at the deploy alert in #releases before the 3pm cut?",
          ]}
          timestamp={Date.parse("2026-07-12T10:02:00Z")}
        />
        <MessageBubble
          role="assistant"
          textBlocks={["Looking at the health checks on the api pool now."]}
          timestamp={Date.parse("2026-07-12T10:03:00Z")}
        />
        <TeammateSlackPost
          edited
          text="Looking at it now, back in a few minutes."
          timestamp={Date.parse("2026-07-12T10:03:10Z")}
          onDelete={noop}
          onEdit={noop}
        />
        <TeammateSlackPost
          text="The alert is a flaky health check on `api-2`. I restarted it and the deploy is green again."
          timestamp={Date.parse("2026-07-12T10:09:00Z")}
          onDelete={noop}
          onEdit={noop}
        />
      </TeammateThreadPanel>
    </div>
  ),
};

/** The same pane with the editor open on a post. */
export const InThreadPaneEditing: Story = {
  render: () => (
    <div style={{ width: 420, height: 420, border: "1px solid var(--border)" }}>
      <TeammateThreadPanel
        surface="slack"
        title="Can you look at the deploy alert in #releases before the 3pm cut?"
        onClose={noop}
      >
        <MessageBubble
          author="Sam Rivera"
          role="user"
          textBlocks={["Is the deploy alert real?"]}
          timestamp={Date.parse("2026-07-12T10:02:00Z")}
        />
        <TeammateSlackPost
          edit={{ busy: false, error: null, onSave: noop, onCancel: noop }}
          text="The alert is a flaky health check on `api-2`. I restarted it."
          timestamp={Date.parse("2026-07-12T10:09:00Z")}
        />
      </TeammateThreadPanel>
    </div>
  ),
};
