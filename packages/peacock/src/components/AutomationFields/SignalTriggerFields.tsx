import {
  FOLLOW_EVENT_GROUPS,
  SIGNAL_EVENT_LABELS,
  SIGNAL_EVENT_ORDER,
} from "@argus/client-core";
import type {
  RemoteSignalEventKind,
  RemoteSignalTrigger,
} from "@argus/remote-protocol";
import type { ReactNode } from "react";
import { FormField } from "../FormField/FormField";
import { Input } from "../Input/Input";
import { ToggleList } from "../ToggleList/ToggleList";
import styles from "./AutomationFields.module.css";
import { type DailyPacing, PacingFields } from "./PacingFields";

const HINTS: Partial<Record<RemoteSignalEventKind, string>> = {
  new_issue: "In this automation's projects",
  new_pr: "In this automation's projects",
  ci_failed: "On a pull request you opened",
  thread_reply: "In a followed thread",
  channel_message: "In a followed channel",
  feature_mentioned: "A followed PR's feature, in a channel Argus is in",
  pr_comment: "On a followed pull request",
  project_issue: "In a followed Linear project",
  issue_comment: "On a followed Linear issue",
};

const GROUP_TITLES = {
  Slack: "Followed in Slack",
  GitHub: "Followed on GitHub",
  Linear: "Followed in Linear",
} as const;

/** Every event in the picker's order, so `on` stays stable however it is toggled. */
const ALL_EVENTS: RemoteSignalEventKind[] = [
  ...SIGNAL_EVENT_ORDER,
  ...FOLLOW_EVENT_GROUPS.flatMap((g) => g.kinds),
];

/** What a signal trigger reacts to, grouped by source, an optional label filter, what it follows, and its pacing. */
export function SignalTriggerFields({
  disabled,
  following,
  signal,
  timezone,
  onChange,
}: {
  disabled?: boolean;
  /** The Following section, for a saved automation; it goes below the events. */
  following?: ReactNode;
  signal: RemoteSignalTrigger;
  /** The automation's zone, which a daily run's time is read in. */
  timezone: string;
  onChange: (signal: RemoteSignalTrigger) => void;
}) {
  const toggled = (selection: string[]) =>
    onChange({
      ...signal,
      on: ALL_EVENTS.filter((k) => selection.includes(k)),
    });
  const list = (kinds: RemoteSignalEventKind[]) => (
    <ToggleList
      disabled={disabled}
      emptyMessage=""
      options={kinds.map((id) => ({
        id,
        label: SIGNAL_EVENT_LABELS[id],
        hint: HINTS[id],
      }))}
      selection={signal.on}
      onChange={toggled}
    />
  );

  return (
    <div className={styles.schedule}>
      <p className={styles.caption}>
        Checks GitHub, GitLab and Linear every two minutes and runs when one of
        these happens. Linear only reports new and assigned issues, and only
        while it is connected on this computer.
      </p>
      <FormField
        label="Run when"
        error={signal.on.length === 0 ? "Pick at least one event." : undefined}
      >
        <div className={styles.eventGroups}>
          <span className={styles.subLabel}>In its projects</span>
          {list(SIGNAL_EVENT_ORDER)}
          {FOLLOW_EVENT_GROUPS.map((group) => (
            <div className={styles.eventGroup} key={group.source}>
              <span className={styles.subLabel}>
                {GROUP_TITLES[group.source]}
              </span>
              {list(group.kinds)}
            </div>
          ))}
        </div>
      </FormField>
      {following}
      <FormField
        label="Only with labels"
        helper="Any of these, for events in its projects. Leave empty for every item."
      >
        <Input
          mono
          disabled={disabled}
          placeholder="bug, needs-triage"
          value={signal.labels.join(", ")}
          onChange={(e) =>
            onChange({
              ...signal,
              labels: e.target.value
                .split(",")
                .map((l) => l.trim())
                .filter(Boolean),
            })
          }
        />
      </FormField>
      <PacingFields
        daily={{ timezone }}
        disabled={disabled}
        pacing={signal}
        onChange={(pacing: DailyPacing) => onChange({ ...signal, ...pacing })}
      />
    </div>
  );
}
