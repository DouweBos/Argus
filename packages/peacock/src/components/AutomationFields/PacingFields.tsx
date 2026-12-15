import { FormField } from "../FormField/FormField";
import { Input } from "../Input/Input";
import { SegmentedControl } from "../SegmentedControl/SegmentedControl";
import styles from "./AutomationFields.module.css";

export interface Pacing {
  fire: "batch" | "each";
  max_runs_per_hour: number;
}

/** A signal trigger's pacing, which may also wait for one run a day at `daily_at`. */
export interface DailyPacing {
  fire: "batch" | "daily" | "each";
  max_runs_per_hour: number;
  daily_at?: string | null;
}

export const DEFAULT_DAILY_AT = "09:00";

type PacingFieldsProps = { disabled?: boolean } & (
  | {
      /** Offers "Once a day at a set time", read in this zone. */
      daily: { timezone: string };
      pacing: DailyPacing;
      onChange: (pacing: DailyPacing) => void;
    }
  | { daily?: undefined; pacing: Pacing; onChange: (pacing: Pacing) => void }
);

/** How an event trigger turns events into runs: one each, batched or once a day, and how many an hour. */
export function PacingFields(props: PacingFieldsProps) {
  const { daily, disabled } = props;
  const pacing: DailyPacing = props.pacing;
  // Only the daily variant can produce `fire: "daily"`, so the narrower callback never sees it.
  const onChange = props.onChange as (pacing: DailyPacing) => void;
  const options = [
    { label: "One per event", value: "each" as const },
    { label: "One for everything new", value: "batch" as const },
    ...(daily
      ? [{ label: "Once a day at a set time", value: "daily" as const }]
      : []),
  ];

  return (
    <div className={styles.pacing}>
      <FormField label="Runs">
        <SegmentedControl
          options={options}
          value={pacing.fire}
          onChange={(fire) =>
            onChange({
              ...pacing,
              fire,
              ...(fire === "daily" && {
                daily_at: pacing.daily_at || DEFAULT_DAILY_AT,
              }),
            })
          }
        />
      </FormField>
      {daily && pacing.fire === "daily" ? (
        <FormField
          label="At"
          helper={`Events wait, and one run at this time gets all of them. In ${daily.timezone}.`}
        >
          <Input
            disabled={disabled}
            type="time"
            value={pacing.daily_at || DEFAULT_DAILY_AT}
            onChange={(e) =>
              onChange({
                ...pacing,
                daily_at: e.target.value || DEFAULT_DAILY_AT,
              })
            }
          />
        </FormField>
      ) : (
        <FormField label="At most, per hour">
          <Input
            disabled={disabled}
            type="number"
            min={1}
            max={60}
            value={String(pacing.max_runs_per_hour)}
            onChange={(e) => {
              const n = Math.round(Number(e.target.value));
              onChange({
                ...pacing,
                max_runs_per_hour: Number.isFinite(n)
                  ? Math.min(60, Math.max(1, n))
                  : 4,
              });
            }}
          />
        </FormField>
      )}
    </div>
  );
}
