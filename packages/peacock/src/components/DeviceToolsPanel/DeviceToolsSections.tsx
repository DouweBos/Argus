import {
  DEVICE_LOCATION_PRESETS,
  DEVICE_PERMISSION_LABELS,
  parseDeviceLocation,
  type DevicePermission,
  type DevicePermissionChange,
} from "@argus/client-core";
import { useState, type ReactNode } from "react";
import {
  BellIcon,
  CalendarIcon,
  CameraIcon,
  LocationIcon,
  MicIcon,
  PersonIcon,
  PhotoIcon,
} from "../../icons/Icons";
import { Button } from "../Button/Button";
import { TextArea } from "../Input/Input";
import { Select } from "../Select/Select";
import { SettingsGroup, SettingsRow } from "../SettingsGroup/SettingsGroup";
import styles from "./DeviceToolsPanel.module.css";
import {
  ButtonRow,
  CardBody,
  FieldWithButton,
  ForegroundApp,
  type DeviceToolsContext,
} from "./parts";

const PERMISSION_ICONS: Record<DevicePermission, ReactNode> = {
  camera: <CameraIcon />,
  microphone: <MicIcon />,
  photos: <PhotoIcon />,
  contacts: <PersonIcon />,
  calendar: <CalendarIcon />,
  location: <LocationIcon />,
  notifications: <BellIcon />,
};

export function DeviceToolsLocation({ ctx }: { ctx: DeviceToolsContext }) {
  const [custom, setCustom] = useState("");
  const point = parseDeviceLocation(custom);

  return (
    <SettingsGroup title="Location">
      <SettingsRow
        control={
          <Select
            aria-label="Location preset"
            value=""
            onChange={(e) => {
              const preset = DEVICE_LOCATION_PRESETS.find(
                (p) => p.name === e.target.value,
              );
              if (preset) {
                ctx.act({
                  action: "location",
                  latitude: preset.latitude,
                  longitude: preset.longitude,
                });
              }
            }}
          >
            <option disabled value="">
              Choose
            </option>
            {DEVICE_LOCATION_PRESETS.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}
              </option>
            ))}
          </Select>
        }
        title="Preset"
      />
      <SettingsRow
        stacked
        control={
          <FieldWithButton
            disabled={point === null}
            label="Set"
            placeholder="Latitude, longitude"
            value={custom}
            onChange={setCustom}
            onSubmit={() => point && ctx.act({ action: "location", ...point })}
          />
        }
        title="Custom"
      />
      {ctx.supports("clear_location") && (
        <SettingsRow
          control={
            <Button
              size="sm"
              variant="secondary"
              onClick={() => ctx.act({ action: "clear_location" })}
            >
              Clear
            </Button>
          }
          description="Back to the simulator's default."
          title="Simulated location"
        />
      )}
    </SettingsGroup>
  );
}

export function DeviceToolsApp({ ctx }: { ctx: DeviceToolsContext }) {
  const app = ctx.state.foreground_app;

  return (
    <SettingsGroup title="App">
      <SettingsRow
        control={
          <ButtonRow>
            <Button
              disabled={app === null}
              size="sm"
              variant="danger"
              onClick={() => ctx.act({ action: "terminate_app" })}
            >
              Terminate
            </Button>
            <Button
              disabled={app === null}
              size="sm"
              variant="secondary"
              onClick={() => ctx.act({ action: "relaunch_app" })}
            >
              Relaunch
            </Button>
          </ButtonRow>
        }
        title={<ForegroundApp app={app} />}
      />
    </SettingsGroup>
  );
}

export function DeviceToolsPermissions({ ctx }: { ctx: DeviceToolsContext }) {
  const app = ctx.state.foreground_app;

  return (
    <SettingsGroup
      footer={app === null ? "Open an app to change its permissions." : null}
      title="Permissions"
    >
      {ctx.state.permissions.map((permission) => (
        <SettingsRow
          key={permission}
          control={
            <Select
              aria-label={`Change ${DEVICE_PERMISSION_LABELS[permission]}`}
              disabled={app === null}
              value=""
              onChange={(e) =>
                ctx.act({
                  action: "permission",
                  permission,
                  change: e.target.value as DevicePermissionChange,
                })
              }
            >
              <option disabled value="">
                Change
              </option>
              <option value="grant">Grant</option>
              <option value="revoke">Revoke</option>
              <option value="reset">Reset</option>
            </Select>
          }
          title={
            <span className={styles.permission}>
              <span className={styles.permissionIcon}>
                {PERMISSION_ICONS[permission]}
              </span>
              {DEVICE_PERMISSION_LABELS[permission]}
            </span>
          }
        />
      ))}
    </SettingsGroup>
  );
}

export function DeviceToolsPush({ ctx }: { ctx: DeviceToolsContext }) {
  const [payload, setPayload] = useState("");
  const app = ctx.state.foreground_app;
  const trimmed = payload.trim();

  return (
    <SettingsGroup
      footer="Plain text becomes the alert; a JSON object is sent as is."
      title="Notifications"
    >
      <CardBody>
        <div className={styles.push}>
          <TextArea
            aria-label="Message or JSON payload"
            className={styles.payload}
            placeholder="Message or JSON payload"
            rows={2}
            value={payload}
            onChange={(e) => setPayload(e.target.value)}
          />
          <div className={styles.pushFoot}>
            <ForegroundApp app={app} />
            <Button
              disabled={app === null || trimmed === ""}
              size="sm"
              variant="secondary"
              onClick={() =>
                ctx
                  .run({ action: "push", payload: trimmed })
                  .then((ok) => ok && setPayload(""))
                  .catch(() => {})
              }
            >
              Send push
            </Button>
          </div>
        </div>
      </CardBody>
    </SettingsGroup>
  );
}

export function DeviceToolsUrl({ ctx }: { ctx: DeviceToolsContext }) {
  const [url, setUrl] = useState("");
  const trimmed = url.trim();

  return (
    <SettingsGroup title="Open URL">
      <CardBody>
        <FieldWithButton
          disabled={trimmed === ""}
          label="Open"
          placeholder="https:// or myapp://"
          value={url}
          onChange={setUrl}
          onSubmit={() =>
            ctx
              .run({ action: "open_url", url: trimmed })
              .then((ok) => ok && setUrl(""))
              .catch(() => {})
          }
        />
      </CardBody>
    </SettingsGroup>
  );
}
