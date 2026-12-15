/**
 * An automation's toolbar: enable switch, Run Now, the owning teammate when
 * a duty, More (Duplicate, Move to teammate, Delete), and Save Changes only
 * while there is something to save.
 */

import type { RemoteAutomation } from "@argus/remote-protocol";
import type { ContextMenuItem } from "@argus/peacock";
import { Button, Icons, OverflowMenu, Toggle } from "@argus/peacock";
import { useAutomationsStore } from "../../stores/automations";
import { useTeammatesStore } from "../../stores/teammates";
import { TeammateOwnershipButton } from "../teammates/TeammateOwnershipButton";
import { showTeammatePage } from "../teammates/teammateNav";

export interface AutomationToolbarProps {
  automation: RemoteAutomation;
  hasControl: boolean;
  /** Unsaved changes on any page. */
  dirty: boolean;
  /** Some page can't be saved as it is. */
  invalid: boolean;
  saving: boolean;
  duplicating: boolean;
  onSave: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

export function AutomationToolbar({
  automation,
  dirty,
  duplicating,
  hasControl,
  invalid,
  onDelete,
  onDuplicate,
  onSave,
  saving,
}: AutomationToolbarProps) {
  const triggering = useAutomationsStore((s) =>
    s.triggering.includes(automation.id),
  );
  const teammates = useTeammatesStore((s) => s.summaries);
  const store = useAutomationsStore.getState;
  const isDuty = Boolean(automation.teammate_id);
  if (!hasControl) {
    return isDuty ? <TeammateOwnershipButton automation={automation} /> : null;
  }

  const move = async (teammateId: string | null) => {
    const teammate = await useTeammatesStore
      .getState()
      .promote(automation.id, teammateId);
    if (teammate) {
      showTeammatePage(teammate.id, "duties");
    }
  };

  const more: ContextMenuItem[] = [
    { label: "Duplicate", disabled: duplicating, onClick: onDuplicate },
    ...(isDuty
      ? []
      : [
          {
            label: "Move to teammate",
            children: [
              { label: "New teammate", onClick: () => void move(null) },
              ...teammates.map((t) => ({
                label: t.teammate.name,
                onClick: () => void move(t.teammate.id),
              })),
            ],
          },
        ]),
    { separator: true },
    { label: "Delete", danger: true, onClick: onDelete },
  ];
  const running = triggering || automation.running;

  return (
    <>
      <Toggle
        checked={automation.enabled}
        onChange={(enabled) => void store().setEnabled(automation.id, enabled)}
      >
        {automation.enabled ? "Enabled" : "Paused"}
      </Toggle>
      <Button
        disabled={running}
        leading={<Icons.PlayIcon size={12} />}
        size="sm"
        variant="secondary"
        onClick={() => void store().runNow(automation.id)}
      >
        {running ? "Running" : "Run Now"}
      </Button>
      {isDuty && <TeammateOwnershipButton automation={automation} />}
      <OverflowMenu items={more} placement="below" title="More" />
      {(dirty || saving) && (
        <Button
          disabled={saving || invalid}
          size="sm"
          title={invalid ? "Fix the pages marked with a warning first" : "Save every page's changes"}
          onClick={onSave}
        >
          {saving ? "Saving" : "Save Changes"}
        </Button>
      )}
    </>
  );
}
