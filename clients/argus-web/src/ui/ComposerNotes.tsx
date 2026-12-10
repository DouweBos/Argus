/** What sits over the composer's input about the next send: the message it replies to, and a runner switch still waiting. */

import { useEffect } from "react";
import { MessageQuote } from "@argus/peacock";
import { useAgentsStore } from "../stores/agents";
import { useComposerQuoteStore } from "../stores/composerQuote";
import { pendingSwitchHint, useRunnerSwitchStore } from "../stores/runnerSwitch";
import styles from "./ComposerNotes.module.css";

/** The pending reply's quote, dismissed by its × or Esc in the input. */
export function ComposerQuoteChip({ agentId }: { agentId: string }) {
  const quote = useComposerQuoteStore((s) =>
    s.quote?.agentId === agentId ? s.quote : null,
  );
  const clear = useComposerQuoteStore((s) => s.clear);
  if (!quote) {
    return null;
  }

  return (
    <div className={styles.note}>
      <MessageQuote
        role={quote.role}
        text={quote.text}
        onDismiss={() => clear(agentId)}
      />
    </div>
  );
}

/** "Switches to Codex when this reply finishes", until the agent's status shows it did. */
export function RunnerSwitchHint({ agentId }: { agentId: string }) {
  const pending = useRunnerSwitchStore((s) => s.pendingByAgent[agentId]);
  const clearPending = useRunnerSwitchStore((s) => s.clearPending);
  const status = useAgentsStore((s) => s.statusByAgent[agentId]);
  const hint = pendingSwitchHint(pending, status);
  useEffect(() => {
    if (pending && !hint) {
      clearPending(agentId);
    }
  }, [agentId, clearPending, hint, pending]);
  if (!hint) {
    return null;
  }

  return <div className={[styles.note, styles.hint].join(" ")}>{hint}</div>;
}
