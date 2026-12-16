/**
 * The Argus assistant's one chat: its transcript with change cards, and the
 * composer. Shown full window at `/assistant` and in the side panel.
 */

import { useEffect } from "react";
import type { AssistantSurface } from "@argus/remote-protocol";
import {
  Banner,
  Button,
  EmptyState,
  FlatIconButton,
  Icons,
  Spinner,
} from "@argus/peacock";
import { useAssistantStore } from "../../stores/assistant";
import { useConnectionStore } from "../../stores/connection";
import { ChatInput } from "../ChatInput";
import { AgentTranscript } from "../transcript/AgentTranscript";
import styles from "./AssistantChat.module.css";

/** The Mac's examples, so every platform's empty chat says the same. */
export const ASSISTANT_EXAMPLES = [
  "“Switch to the light theme”",
  "“Make the editor font 14”",
  "“Where do I turn off finished banners?”",
];

/** What the assistant is for, until the first message. */
export function AssistantGreeting() {
  return (
    <EmptyState
      icon={<Icons.SparklesIcon size={22} />}
      title="Argus Assistant"
      body="Change a setting, ask how something works, or find a screen."
      action={
        <ul className={styles.examples}>
          {ASSISTANT_EXAMPLES.map((example) => (
            <li key={example}>{example}</li>
          ))}
        </ul>
      }
    />
  );
}

/** Starts a fresh chat; the toolbar's on `/assistant`, the header's in the panel. */
export function NewAssistantChatButton() {
  const reset = useAssistantStore((s) => s.reset);
  const opening = useAssistantStore((s) => s.opening);
  const opened = useAssistantStore((s) => s.opened);
  const hasControl = useConnectionStore((s) => s.hasControl());
  if (!hasControl) {
    return null;
  }

  return (
    <FlatIconButton
      disabled={opening || !opened}
      icon={<Icons.ComposeIcon size={14} />}
      label="New chat"
      onClick={() => void reset()}
    />
  );
}

export function AssistantChat({
  surface,
  header = false,
}: {
  surface: AssistantSurface;
  /** A title row with New chat, where there is no toolbar to hold it. */
  header?: boolean;
}) {
  const ready = useConnectionStore((s) => s.connection === "ready");
  const hasControl = useConnectionStore((s) => s.hasControl());
  const opened = useAssistantStore((s) => s.opened);
  const error = useAssistantStore((s) => s.error);
  const open = useAssistantStore((s) => s.open);

  useEffect(() => {
    if (ready && hasControl && !opened) {
      void open(surface);
    }
  }, [ready, hasControl, opened, open, surface]);

  let body;
  if (!hasControl) {
    body = (
      <EmptyState
        icon={<Icons.LockIcon size={22} />}
        title="Needs control"
        body="This browser can only watch. Pair it with control to talk to the assistant."
      />
    );
  } else if (opened) {
    body = (
      <>
        <div className={`aw-main ${styles.scroller}`}>
          <AgentTranscript
            key={opened.agent_id}
            agentId={opened.agent_id}
            agentName="Assistant"
            empty={<AssistantGreeting />}
          />
        </div>
        <div className={`aw-chat-dock ${styles.dock}`}>
          <ChatInput
            key={opened.agent_id}
            agentId={opened.agent_id}
            sessionId={opened.session_id}
          />
        </div>
      </>
    );
  } else if (error) {
    body = (
      <Banner
        className={styles.error}
        tone="error"
        trailing={
          <Button size="sm" onClick={() => void open(surface)}>
            Try again
          </Button>
        }
      >
        {error}
      </Banner>
    );
  } else {
    body = (
      <div className="aw-center">
        <Spinner />
      </div>
    );
  }

  return (
    <div className={styles.chat}>
      {header && (
        <div className={styles.header}>
          <Icons.SparklesIcon className={styles.headerIcon} size={13} />
          <span className={styles.title}>Argus Assistant</span>
          <NewAssistantChatButton />
        </div>
      )}
      {body}
    </div>
  );
}
