/** An assistant change in the chat (settings, an automation, a teammate, or a teammate's line about itself), with Undo while the computer still remembers it. */

import { useEffect } from "react";
import {
  type AssistantChangeSummary,
  assistantChangeTitle,
} from "@argus/client-core";
import { AssistantChangeCard } from "@argus/peacock";
import { useAssistantStore } from "../../stores/assistant";
import { useConnectionStore } from "../../stores/connection";

export function AssistantChange({
  change,
}: {
  change: AssistantChangeSummary;
}) {
  const known = useAssistantStore((s) => s.changes[change.id]);
  const undoing = useAssistantStore((s) => s.undoing.includes(change.id));
  const undo = useAssistantStore((s) => s.undo);
  const ensureChange = useAssistantStore((s) => s.ensureChange);
  const ready = useConnectionStore((s) => s.connection === "ready");
  const hasControl = useConnectionStore((s) => s.hasControl());

  useEffect(() => {
    if (ready && change.undoable) {
      ensureChange(change.id);
    }
  }, [ready, change.id, change.undoable, ensureChange]);

  // Older hosts' stored changes carry no `undoable`; they were all settings, which can be undone.
  const undoable =
    change.undoable && known !== undefined && known.undoable !== false;

  return (
    <AssistantChangeCard
      kind={change.kind}
      line={change.line}
      rows={change.rows}
      subject={change.subject}
      title={assistantChangeTitle(change)}
      undoing={undoing}
      undone={known?.undone === true}
      onUndo={
        undoable && hasControl
          ? () => {
              undo(change.id).catch(() => {});
            }
          : undefined
      }
    />
  );
}
