/** Device Tools docked beside the device's screen, wired to the gateway. */

import { useEffect } from "react";
import { DeviceToolsDrawer } from "@argus/peacock";
import type { RemotePlatform } from "../lib/protocol";
import {
  canCopyImage,
  copyImage,
  useDeviceToolsStore,
} from "../stores/deviceTools";
import styles from "./DeviceToolsDock.module.css";

export function DeviceToolsDock({
  deviceId,
  platform,
  onClose,
}: {
  deviceId: string;
  platform: RemotePlatform;
  onClose: () => void;
}) {
  const tools = useDeviceToolsStore();
  const { open, close } = tools;

  useEffect(() => {
    open(deviceId, platform).catch(() => {});

    return close;
  }, [deviceId, platform, open, close]);

  const screenshot = tools.deviceId === deviceId ? tools.screenshot : null;

  return (
    <div className={styles.dock}>
      <DeviceToolsDrawer
        capturing={tools.capturing}
        error={tools.error}
        loading={tools.loading}
        notice={tools.notice}
        platform={platform}
        running={tools.running}
        screenshot={screenshot}
        state={tools.deviceId === deviceId ? tools.state : null}
        onClose={onClose}
        onCopyScreenshot={
          screenshot && canCopyImage()
            ? () => {
                copyImage(screenshot).catch(() => {});
              }
            : undefined
        }
        onPressButton={(button) => {
          tools.press(button).catch(() => {});
        }}
        onRun={tools.run}
        onTakeScreenshot={() => {
          tools.takeScreenshot().catch(() => {});
        }}
      />
    </div>
  );
}
