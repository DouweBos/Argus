/** Says so when Xcode's DeviceHub swallows a simulator's input, and offers the restart that frees it. */

import { useState } from "react";
import { Banner, Button } from "@argus/peacock";
import {
  DEVICE_HUB_BLOCKED_MESSAGE,
  RESTARTING_SIMULATOR_LABEL,
  RESTART_SIMULATOR_LABEL,
} from "@argus/client-core";
import type { RemotePlatform } from "../lib/protocol";
import { useDevicesStore } from "../stores/devices";

export function DeviceInputBlocked({
  deviceId,
  platform,
  canRestart,
}: {
  deviceId: string;
  platform: RemotePlatform;
  /** Control-tier: a monitor only sees why its view is dead. */
  canRestart: boolean;
}) {
  const restartDevice = useDevicesStore((s) => s.restartDevice);
  const [restarting, setRestarting] = useState(false);

  return (
    <Banner
      tone="warning"
      trailing={
        canRestart && (
          <Button
            size="sm"
            variant="secondary"
            disabled={restarting}
            onClick={() => {
              setRestarting(true);
              restartDevice(deviceId, platform)
                .catch(() => {})
                .finally(() => setRestarting(false));
            }}
          >
            {restarting ? RESTARTING_SIMULATOR_LABEL : RESTART_SIMULATOR_LABEL}
          </Button>
        )
      }
    >
      {DEVICE_HUB_BLOCKED_MESSAGE}
    </Banner>
  );
}
