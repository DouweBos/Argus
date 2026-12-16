/** An assistant change in the chat (settings, an automation, a teammate, or a teammate's line about itself), with Undo while the computer still remembers it, and a follow's Catch up. */

import { useEffect } from "react";
import {
  type AssistantChangeSummary,
  assistantCatchUpOffer,
  assistantChangeTitle,
} from "@argus/client-core";
import { AssistantChangeCard } from "@argus/peacock";
import { appNavigate } from "../../routing/router";
import { useAssistantStore } from "../../stores/assistant";
import { useConnectionStore } from "../../stores/connection";

export function AssistantChange({
  change,
}: {
  change: AssistantChangeSummary;
}) {
  const known = useAssistantStore((s) => s.changes[change.id]);
  const undoing = useAssistantStore((s) => s.undoing.includes(change.id));
  const catchingUp = useAssistantStore((s) =>
    s.catchingUp.includes(change.id),
  );
  const undo = useAssistantStore((s) => s.undo);
  const catchUp = useAssistantStore((s) => s.catchUp);
  const ensureChange = useAssistantStore((s) => s.ensureChange);
  const ready = useConnectionStore((s) => s.connection === "ready");
  const hasControl = useConnectionStore((s) => s.hasControl());
  // A Catch up started elsewhere shows only on the live change.
  const offerable = change.catchUp !== null && change.catchUp.run_id === null;

  useEffect(() => {
    if (ready && (change.undoable || offerable)) {
      ensureChange(change.id);
    }
  }, [ready, change.id, change.undoable, offerable, ensureChange]);

  // Older hosts' stored changes carry no `undoable`; they were all settings, which can be undone.
  const undoable =
    change.undoable && known !== undefined && known.undoable !== false;
  const undone = known?.undone === true;
  const offer = assistantCatchUpOffer(
    known?.catch_up ?? change.catchUp,
    undone,
  );

  return (
    <AssistantChangeCard
      catchingUp={catchingUp}
      kind={change.kind}
      line={change.line}
      rows={change.rows}
      subject={change.subject}
      title={assistantChangeTitle(change)}
      undoing={undoing}
      undone={undone}
      onCatchUp={
        offer?.state === "offer" && hasControl
          ? () => {
              catchUp(change.id).catch(() => {});
            }
          : undefined
      }
      onUndo={
        undoable && hasControl
          ? () => {
              undo(change.id).catch(() => {});
            }
          : undefined
      }
      onViewRun={
        offer?.state === "started"
          ? () =>
              appNavigate({
                name: "automationRun",
                automationId: offer.automationId,
                runId: offer.runId,
              })
          : undefined
      }
    />
  );
}
