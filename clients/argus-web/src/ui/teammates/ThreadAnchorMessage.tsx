/** A side thread's first message in the teammate's conversation, its replies a click away. */

import type { TeammateThread } from "@argus/remote-protocol";
import { MessageBubble, TeammateThreadReplies } from "@argus/peacock";
import type { RemoteMessage } from "../../lib/protocol";
import { threadReplyLabel } from "./threadAnchors";

export function ThreadAnchorMessage({
  active,
  canReply,
  msg,
  thread,
  onOpen,
}: {
  msg: RemoteMessage;
  thread: TeammateThread;
  /** Its thread is open beside the conversation. */
  active: boolean;
  canReply: boolean;
  onOpen: () => void;
}) {
  return (
    <MessageBubble
      author={msg.author}
      footer={
        <TeammateThreadReplies
          active={active}
          label={threadReplyLabel(thread, canReply)}
          surface={thread.surface}
          unread={thread.unread === true && !active}
          onOpen={onOpen}
        />
      }
      role="user"
      textBlocks={msg.text_blocks}
      timestamp={msg.timestamp}
    />
  );
}
