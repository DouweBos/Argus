import type {
  DeviceToolAction,
  DeviceToolPlatform,
  DeviceToolRequest,
  DeviceToolState,
} from "@argus/client-core";
import { CheckIcon, WarningIcon } from "../../icons/Icons";
import { SegmentedControl } from "../SegmentedControl/SegmentedControl";
import { SettingsGroup, SettingsRow } from "../SettingsGroup/SettingsGroup";
import { Spinner } from "../Spinner/Spinner";
import { DeviceToolsAccessibility } from "./DeviceToolsAccessibility";
import { DeviceToolsHardware } from "./DeviceToolsHardware";
import styles from "./DeviceToolsPanel.module.css";
import {
  DeviceToolsApp,
  DeviceToolsLocation,
  DeviceToolsPermissions,
  DeviceToolsPush,
  DeviceToolsUrl,
} from "./DeviceToolsSections";
import { ToolToggle, type DeviceToolsContext } from "./parts";

export interface DeviceToolsPanelProps {
  platform: DeviceToolPlatform;
  /** Null until `devices.tool_state` answers. */
  state: DeviceToolState | null;
  loading?: boolean;
  /** The action in flight; everything is disabled while one runs. */
  running?: DeviceToolAction | null;
  error?: string | null;
  /** One line after an action without visible state, like a sent push. */
  notice?: string | null;
  /** The last screenshot as an image URL (data: or blob:). */
  screenshot?: string | null;
  capturing?: boolean;
  /** Resolves whether the action went through, so a sent field can clear. */
  onRun: (request: DeviceToolRequest) => Promise<boolean>;
  onPressButton: (button: string) => void;
  onTakeScreenshot: () => void;
  /** Omitted where the browser can't put an image on the clipboard. */
  onCopyScreenshot?: () => void;
}

/**
 * Device Tools for one simulator or Android device, matching the Mac's
 * popover and the phone's sheet. Shows only the sections the device supports.
 */
export function DeviceToolsPanel({
  platform,
  state,
  loading = false,
  running = null,
  error = null,
  notice = null,
  screenshot = null,
  capturing = false,
  onRun,
  onPressButton,
  onTakeScreenshot,
  onCopyScreenshot,
}: DeviceToolsPanelProps) {
  const busy = running !== null;

  return (
    <div className={styles.panel}>
      <StatusLine error={error} notice={notice} />
      {state ? (
        <fieldset
          aria-busy={busy}
          className={
            busy ? `${styles.sections} ${styles.busy}` : styles.sections
          }
          disabled={busy}
        >
          <DeviceToolsHardware
            capturing={capturing}
            platform={platform}
            screenshot={screenshot}
            onCopy={onCopyScreenshot}
            onPress={onPressButton}
            onTake={onTakeScreenshot}
          />
          <Sections
            ctx={{
              busy,
              platform,
              state,
              run: onRun,
              act: (request) => {
                onRun(request).catch(() => {});
              },
              supports: (a) => state.supported.includes(a),
            }}
          />
        </fieldset>
      ) : (
        loading && (
          <div className={styles.loading}>
            <Spinner aria-label="Loading device tools" size="sm" tone="muted" />
          </div>
        )
      )}
    </div>
  );
}

function Sections({ ctx }: { ctx: DeviceToolsContext }) {
  const { state, supports, act } = ctx;

  return (
    <>
      {supports("appearance") && (
        <SettingsGroup title="Appearance">
          <SettingsRow
            control={
              <SegmentedControl
                aria-label="Theme"
                options={[
                  { value: "light", label: "Light" },
                  { value: "dark", label: "Dark" },
                ]}
                value={state.appearance ?? "light"}
                onChange={(appearance) =>
                  act({ action: "appearance", appearance })
                }
              />
            }
            title="Theme"
          />
        </SettingsGroup>
      )}
      <DeviceToolsAccessibility ctx={ctx} />
      {supports("location") && <DeviceToolsLocation ctx={ctx} />}
      {supports("terminate_app") && <DeviceToolsApp ctx={ctx} />}
      {supports("permission") && state.permissions.length > 0 && (
        <DeviceToolsPermissions ctx={ctx} />
      )}
      {supports("push") && <DeviceToolsPush ctx={ctx} />}
      {supports("open_url") && <DeviceToolsUrl ctx={ctx} />}
      {(supports("wifi") || supports("mobile_data")) && (
        <SettingsGroup title="Network">
          {supports("wifi") && (
            <ToolToggle
              action="wifi"
              ctx={ctx}
              title="Wi-Fi"
              value={state.wifi}
            />
          )}
          {supports("mobile_data") && (
            <ToolToggle
              action="mobile_data"
              ctx={ctx}
              title="Mobile data"
              value={state.mobile_data}
            />
          )}
        </SettingsGroup>
      )}
    </>
  );
}

/** The host's refusal, or what the last action did. */
function StatusLine({
  error,
  notice,
}: {
  error: string | null;
  notice: string | null;
}) {
  if (error) {
    return (
      <p className={`${styles.status} ${styles.error}`} role="alert">
        <WarningIcon size={12} />
        <span>{error}</span>
      </p>
    );
  }
  if (notice) {
    return (
      <p className={styles.status} role="status">
        <CheckIcon size={12} />
        <span>{notice}</span>
      </p>
    );
  }

  return null;
}
