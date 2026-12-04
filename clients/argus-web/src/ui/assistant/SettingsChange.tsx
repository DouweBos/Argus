/** An assistant settings change in the chat, with Undo while the computer still remembers it. */

import { useEffect } from "react";
import {
  type SettingsChange as Change,
  settingsScopeTitle,
} from "@argus/client-core";
import { SettingsChangeCard } from "@argus/peacock";
import { useAssistantStore } from "../../stores/assistant";
import { useConnectionStore } from "../../stores/connection";

export function SettingsChange({ change }: { change: Change }) {
  const known = useAssistantStore((s) => s.changes[change.id]);
  const undoing = useAssistantStore((s) => s.undoing.includes(change.id));
  const undo = useAssistantStore((s) => s.undo);
  const ensureChange = useAssistantStore((s) => s.ensureChange);
  const ready = useConnectionStore((s) => s.connection === "ready");
  const hasControl = useConnectionStore((s) => s.hasControl());

  useEffect(() => {
    if (ready) {
      ensureChange(change.id);
    }
  }, [ready, change.id, ensureChange]);

  return (
    <SettingsChangeCard
      rows={change.rows}
      scopeTitle={settingsScopeTitle(change.scope)}
      undoing={undoing}
      undone={known?.undone === true}
      onUndo={
        known && hasControl
          ? () => {
              undo(change.id).catch(() => {});
            }
          : undefined
      }
    />
  );
}
