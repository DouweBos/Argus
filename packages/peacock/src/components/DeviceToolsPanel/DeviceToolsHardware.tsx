import {
  deviceHardwareButtons,
  type DeviceToolPlatform,
} from "@argus/client-core";
import { Button } from "../Button/Button";
import { SettingsGroup, SettingsRow } from "../SettingsGroup/SettingsGroup";
import styles from "./DeviceToolsPanel.module.css";
import { ButtonRow } from "./parts";

/** Lock/power, volume and a screenshot to download or copy. */
export function DeviceToolsHardware({
  platform,
  screenshot,
  capturing,
  onPress,
  onTake,
  onCopy,
}: {
  platform: DeviceToolPlatform;
  screenshot: string | null;
  capturing: boolean;
  onPress: (button: string) => void;
  onTake: () => void;
  onCopy?: () => void;
}) {
  let takeLabel = screenshot ? "Take Again" : "Take";
  if (capturing) {
    takeLabel = "Taking";
  }
  const take = (
    <Button disabled={capturing} size="sm" variant="secondary" onClick={onTake}>
      {takeLabel}
    </Button>
  );

  return (
    <SettingsGroup title="Hardware">
      <SettingsRow
        stacked
        control={
          <ButtonRow>
            {deviceHardwareButtons(platform).map((b) => (
              <Button
                key={b.id}
                size="sm"
                variant="secondary"
                onClick={() => onPress(b.id)}
              >
                {b.label}
              </Button>
            ))}
          </ButtonRow>
        }
        title="Buttons"
      />
      <SettingsRow
        control={
          screenshot ? (
            <div className={styles.shot}>
              <img
                alt="Device screenshot"
                className={styles.shotImage}
                src={screenshot}
              />
              <div className={styles.shotActions}>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => download(screenshot)}
                >
                  Download
                </Button>
                {onCopy && (
                  <Button size="sm" variant="secondary" onClick={onCopy}>
                    Copy
                  </Button>
                )}
                {take}
              </div>
            </div>
          ) : (
            take
          )
        }
        stacked={screenshot !== null}
        title="Screenshot"
      />
    </SettingsGroup>
  );
}

function download(url: string): void {
  const link = document.createElement("a");
  link.href = url;
  link.download = "Screenshot.png";
  link.click();
}
