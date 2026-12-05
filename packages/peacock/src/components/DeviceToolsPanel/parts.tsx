import type {
  DeviceToolAction,
  DeviceToolPlatform,
  DeviceToolRequest,
  DeviceToolState,
} from "@argus/client-core";
import type { FormEvent, ReactNode } from "react";
import { Button } from "../Button/Button";
import { Input } from "../Input/Input";
import { SettingsRow } from "../SettingsGroup/SettingsGroup";
import { Toggle } from "../Toggle/Toggle";
import styles from "./DeviceToolsPanel.module.css";

/** What every section reads: the device's state and how to act on it. */
export interface DeviceToolsContext {
  busy: boolean;
  platform: DeviceToolPlatform;
  state: DeviceToolState;
  /** Resolves whether it went through, for a field that clears on success. */
  run: (request: DeviceToolRequest) => Promise<boolean>;
  act: (request: DeviceToolRequest) => void;
  supports: (action: DeviceToolAction) => boolean;
}

type ToggleAction = Extract<
  DeviceToolAction,
  | "bold_text"
  | "button_shapes"
  | "increase_contrast"
  | "invert_colors"
  | "layout_bounds"
  | "mobile_data"
  | "reduce_motion"
  | "reduce_transparency"
  | "screen_reader"
  | "wifi"
>;

/** One on/off setting; null state reads as off, like the native panel. */
export function ToolToggle({
  ctx,
  action,
  title,
  description,
  value,
}: {
  ctx: DeviceToolsContext;
  action: ToggleAction;
  title: string;
  description?: string | null;
  value: boolean | null | undefined;
}) {
  return (
    <SettingsRow
      control={
        <Toggle
          checked={value ?? false}
          disabled={ctx.busy}
          onChange={(enabled) => ctx.act({ action, enabled })}
        />
      }
      description={description ?? undefined}
      title={title}
    />
  );
}

/** The foreground app as a muted id, or why there is none. */
export function ForegroundApp({ app }: { app: string | null }) {
  return (
    <span
      className={app ? styles.appId : styles.noApp}
      title={app ?? undefined}
    >
      {app ?? "No app in the foreground"}
    </span>
  );
}

/** A row of the panel's small secondary buttons. */
export function ButtonRow({ children }: { children: ReactNode }) {
  return <div className={styles.buttons}>{children}</div>;
}

/** Group content without a row label, padded like a row. */
export function CardBody({ children }: { children: ReactNode }) {
  return <div className={styles.cardBody}>{children}</div>;
}

/** A one-line field and its button; Enter submits too. */
export function FieldWithButton({
  value,
  onChange,
  placeholder,
  label,
  disabled,
  onSubmit,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label: string;
  disabled: boolean;
  onSubmit: () => void;
}) {
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!disabled) {
      onSubmit();
    }
  };

  return (
    <form className={styles.field} onSubmit={submit}>
      <Input
        mono
        aria-label={placeholder}
        autoCapitalize="off"
        autoCorrect="off"
        placeholder={placeholder}
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <Button disabled={disabled} size="sm" type="submit" variant="secondary">
        {label}
      </Button>
    </form>
  );
}
