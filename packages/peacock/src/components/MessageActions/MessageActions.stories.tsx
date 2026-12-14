import type { Meta, StoryObj } from "@storybook/react";
import { useState } from "react";
import { ContextMenu } from "../ContextMenu/ContextMenu";
import { MessageBubble } from "../MessageBubble/MessageBubble";
import {
  MessageActions,
  MessageEditForm,
  messageMenuItems,
} from "./MessageActions";

const meta: Meta<typeof MessageActions> = {
  title: "Components/MessageActions",
  component: MessageActions,
  tags: ["autodocs"],
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "A message's reply / copy / edit / fork actions as rows of its right-click `ContextMenu` (`messageMenuItems`), the same actions as hover buttons for a Slack post's `actions` slot, and the in-place editor an edit opens.",
      },
    },
  },
};

export default meta;

type Story = StoryObj<typeof MessageActions>;

const noop = () => {};

/** A message whose right-click opens its actions, as the transcript wires it. */
function WithMenu({
  role,
  text,
  actions,
  open = false,
}: {
  role: "assistant" | "user";
  text: string;
  actions: Parameters<typeof messageMenuItems>[0];
  open?: boolean;
}) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(
    open ? { x: 160, y: 80 } : null,
  );

  return (
    <>
      <MessageBubble
        role={role}
        textBlocks={[text]}
        timestamp={Date.now()}
        onContextMenu={(e) => {
          e.preventDefault();
          setAt({ x: e.clientX, y: e.clientY });
        }}
      />
      {at && (
        <ContextMenu
          items={messageMenuItems(actions)}
          position={at}
          onClose={() => setAt(null)}
        />
      )}
    </>
  );
}

export const OnYourMessage: Story = {
  render: () => (
    <WithMenu
      open
      actions={{ onCopy: noop, onReply: noop, onEdit: noop, onFork: noop }}
      role="user"
      text="Make the login form validate on blur."
    />
  ),
};

export const OnAReply: Story = {
  render: () => (
    <WithMenu
      open
      actions={{ onCopy: noop, onReply: noop, onFork: noop }}
      role="assistant"
      text="Done — validation now runs when the field loses focus."
    />
  ),
};

export const CopyOnly: Story = {
  render: () => (
    <WithMenu
      open
      actions={{ onCopy: noop }}
      role="assistant"
      text="A finished chat can still be copied from."
    />
  ),
};

export const RightClickToOpen: Story = {
  render: () => (
    <WithMenu
      actions={{ onCopy: noop, onReply: noop, onEdit: noop, onFork: noop }}
      role="user"
      text="Right-click this message for its actions."
    />
  ),
};

export const WithDelete: Story = {
  render: () => (
    <MessageBubble
      actions={<MessageActions onDelete={noop} onEdit={noop} />}
      role="assistant"
      textBlocks={["A reply posted to Slack can be edited or deleted there."]}
    />
  ),
};

export const Editing: StoryObj<typeof MessageEditForm> = {
  render: () => (
    <MessageEditForm
      hint="The chat rewinds to this message; everything after it is discarded."
      initialText="Make the login form validate on blur."
      saveLabel="Edit & restore"
      timestamp={Date.now()}
      onCancel={noop}
      onSave={noop}
    />
  ),
};

export const EditFailed: StoryObj<typeof MessageEditForm> = {
  render: () => (
    <MessageEditForm
      error="The computer didn't answer in time."
      initialText="Make the login form validate on blur."
      saveLabel="Edit & restore"
      onCancel={noop}
      onSave={noop}
    />
  ),
};

export const EditThenSave: StoryObj<typeof MessageEditForm> = {
  render: () => {
    const [text, setText] = useState("Make the login form validate on blur.");
    const [editing, setEditing] = useState(true);

    return editing ? (
      <MessageEditForm
        initialText={text}
        onCancel={() => setEditing(false)}
        onSave={(next) => {
          setText(next);
          setEditing(false);
        }}
      />
    ) : (
      <WithMenu
        actions={{ onEdit: () => setEditing(true) }}
        role="user"
        text={text}
      />
    );
  },
};
