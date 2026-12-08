import type { ReactNode } from "react";
import {
  MessageActions,
  MessageEditForm,
} from "../MessageActions/MessageActions";
import { MessageBubble } from "../MessageBubble/MessageBubble";
import { TeammateThreadSurfaceIcon } from "../TeammateThreadList/TeammateThreadList";
import styles from "./TeammateSlackPost.module.css";

/** An edit in progress on the post. */
export interface TeammateSlackPostEdit {
  busy: boolean;
  error: string | null;
  onSave: (text: string) => void;
  onCancel: () => void;
}

export interface TeammateSlackPostProps {
  /** As posted, Slack mrkdwn. */
  text: string;
  timestamp?: number;
  /** It was changed after it was posted. */
  edited?: boolean;
  renderMarkdown?: (text: string) => ReactNode;
  /** Omit where this client may not change it. */
  onEdit?: () => void;
  onDelete?: () => void;
  /** Open the editor in place of the message. */
  edit?: TeammateSlackPostEdit;
}

/** A reply the teammate posted into a Slack thread, in that thread's chat. */
export function TeammateSlackPost({
  edit,
  edited,
  onDelete,
  onEdit,
  renderMarkdown,
  text,
  timestamp,
}: TeammateSlackPostProps) {
  if (edit) {
    return (
      <MessageEditForm
        busy={edit.busy}
        error={edit.error}
        hint="Changes the message in Slack too."
        initialText={text}
        saveLabel={edit.busy ? "Saving" : "Save"}
        timestamp={timestamp}
        onCancel={edit.onCancel}
        onSave={edit.onSave}
      />
    );
  }

  return (
    <MessageBubble
      actions={
        onEdit || onDelete ? (
          <MessageActions onDelete={onDelete} onEdit={onEdit} />
        ) : undefined
      }
      footer={
        <span className={styles.sent}>
          <TeammateThreadSurfaceIcon size={10} surface="slack" />
          Sent to Slack
          {edited && <span className={styles.edited}>· edited</span>}
        </span>
      }
      renderMarkdown={renderMarkdown}
      role="assistant"
      textBlocks={[text]}
      timestamp={timestamp}
    />
  );
}
