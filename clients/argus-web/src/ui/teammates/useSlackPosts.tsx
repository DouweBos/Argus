/**
 * The replies a Slack thread's teammate posted, slotted into the thread's
 * chat with Edit and Delete where this client has control.
 */

import type { TeammateThread } from "@argus/remote-protocol";
import { type ReactNode, useMemo, useState } from "react";
import { describeError } from "@argus/client-core";
import { ConfirmDialog, TeammateSlackPost } from "@argus/peacock";
import { useConnectionStore } from "../../stores/connection";
import { useTeammatesStore } from "../../stores/teammates";
import type { TranscriptInterleave } from "../transcript/AgentTranscript";
import { renderMarkdown } from "../transcript/TranscriptMessage";
import { slackPostMessage, slackPostsOf, slackPostTs } from "./slackPosts";

export function useSlackPosts(
  teammateId: string,
  thread: TeammateThread | null,
): { interleave: TranscriptInterleave | undefined; dialog: ReactNode } {
  const hasControl = useConnectionStore((s) => s.hasControl());
  const posts = useMemo(() => slackPostsOf(thread), [thread]);
  const messages = useMemo(() => posts.map(slackPostMessage), [posts]);
  const [editing, setEditing] = useState<{ ts: string; busy: boolean; error: string | null } | null>(
    null,
  );
  const [deleting, setDeleting] = useState<string | null>(null);
  const threadId = thread?.id ?? "";
  const store = useTeammatesStore.getState;

  const save = (ts: string, text: string) => {
    setEditing({ ts, busy: true, error: null });
    store()
      .editSlackPost(teammateId, threadId, ts, text)
      .then(() => setEditing(null))
      .catch((err: unknown) => setEditing({ ts, busy: false, error: describeError(err) }));
  };

  const interleave: TranscriptInterleave | undefined = messages.length
    ? {
        messages,
        render: (msg) => {
          const ts = slackPostTs(msg);
          const post = posts.find((p) => p.ts === ts);
          if (!post) {
            return null;
          }

          return (
            <TeammateSlackPost
              edit={
                editing?.ts === post.ts
                  ? {
                      busy: editing.busy,
                      error: editing.error,
                      onCancel: () => setEditing(null),
                      onSave: (text) => save(post.ts, text),
                    }
                  : undefined
              }
              edited={post.edited_at != null}
              renderMarkdown={renderMarkdown}
              text={post.text}
              timestamp={post.at}
              onDelete={hasControl ? () => setDeleting(post.ts) : undefined}
              onEdit={
                hasControl ? () => setEditing({ ts: post.ts, busy: false, error: null }) : undefined
              }
            />
          );
        },
      }
    : undefined;

  const dialog = deleting && (
    <ConfirmDialog
      confirmLabel="Delete"
      destructive
      title="Delete this message from Slack?"
      titleId="delete-slack-post"
      onCancel={() => setDeleting(null)}
      onConfirm={async () => {
        await store().deleteSlackPost(teammateId, threadId, deleting);
        setDeleting(null);
      }}
    >
      It's removed for everyone in the Slack thread, and from this chat.
    </ConfirmDialog>
  );

  return { interleave, dialog };
}
