/**
 * The composer's model chip and picker. With more than one runner installed
 * it has runner tabs: a model on the agent's own runner switches the model, one
 * on another runner moves the chat there (after the reply in progress).
 */

import { useRef, useState } from "react";
import {
  Chip,
  Icons,
  PickerPopover,
  RunnerIcon,
  SegmentedControl,
} from "@argus/peacock";
import { useAgentsStore } from "../stores/agents";
import { useRunnerSwitchStore } from "../stores/runnerSwitch";
import { useStartStore } from "../stores/start";
import styles from "./ComposerModelPicker.module.css";
import {
  DEFAULT_RUNNER_ID,
  pickerRunners,
  runnerModelOptions,
} from "./modelPickerOptions";

export function ComposerModelPicker({
  agentId,
  open,
  onOpenChange,
}: {
  agentId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const status = useAgentsStore((s) => s.statusByAgent[agentId]);
  const models = useAgentsStore(
    (s) => s.capabilitiesByAgent[agentId]?.models,
  );
  const setModel = useAgentsStore((s) => s.setModel);
  const switchRunner = useRunnerSwitchStore((s) => s.switchRunner);
  const runners = pickerRunners(useStartStore((s) => s.runners));
  const chipRef = useRef<HTMLDivElement>(null);
  const ownRunnerId = status?.runner_id ?? DEFAULT_RUNNER_ID;
  const [tab, setTab] = useState<string | null>(null);
  const shownRunnerId = runners.length > 0 ? (tab ?? ownRunnerId) : ownRunnerId;
  const modelValue = status?.model ?? null;
  const ownModels = models ?? [];
  if (ownModels.length === 0 && !modelValue) {
    return null;
  }
  const label =
    ownModels.find((m) => m.value === modelValue)?.displayName ??
    modelValue ??
    "Model";
  const shownRunner = runners.find((r) => r.id === shownRunnerId);
  const options = runnerModelOptions(shownRunner, ownRunnerId, ownModels);
  const own = shownRunnerId === ownRunnerId;
  const close = () => {
    onOpenChange(false);
    setTab(null);
  };

  return (
    <div className="aw-picker-anchor" ref={chipRef}>
      <Chip
        bare
        interactive
        menu
        leading={<Icons.SparklesIcon size={12} />}
        title={runners.length > 0 ? "Switch runner or model" : "Switch model"}
        onClick={() => (open ? close() : onOpenChange(true))}
      >
        {label}
      </Chip>
      {open && (
        <PickerPopover triggerRef={chipRef} onClose={close}>
          {runners.length > 0 && (
            <div className={styles.tabs}>
              <SegmentedControl
                aria-label="Runner"
                options={runners.map((r) => ({
                  value: r.id,
                  label: (
                    <span className={styles.tab}>
                      <RunnerIcon icon={r.icon} size={11} />
                      {r.display_name}
                    </span>
                  ),
                }))}
                value={shownRunnerId}
                onChange={setTab}
              />
            </div>
          )}
          {own && ownModels.length === 0 && (
            <PickerPopover.Empty>Loading models</PickerPopover.Empty>
          )}
          {options.map((m) => (
            <PickerPopover.Option
              key={m.value ?? "default"}
              name={m.name}
              description={m.description}
              selected={own && m.value === modelValue}
              onSelect={() => {
                close();
                if (own && m.value) {
                  setModel(agentId, m.value).catch(() => {});
                } else if (shownRunner) {
                  switchRunner(agentId, shownRunner, m.value).catch(() => {});
                }
              }}
            />
          ))}
        </PickerPopover>
      )}
    </div>
  );
}
