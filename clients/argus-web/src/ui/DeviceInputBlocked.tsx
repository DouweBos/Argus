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

/** The banner's words; an embedder for a different audience brings its own. */
export interface DeviceInputBlockedCopy {
  message: string;
  restart: string;
  restarting: string;
}

const ARGUS_COPY: DeviceInputBlockedCopy = {
  message: DEVICE_HUB_BLOCKED_MESSAGE,
  restart: RESTART_SIMULATOR_LABEL,
  restarting: RESTARTING_SIMULATOR_LABEL,
};

export function DeviceInputBlocked({
  deviceId,
  platform,
  canRestart,
  copy = ARGUS_COPY,
}: {
  deviceId: string;
  platform: RemotePlatform;
  /** Control-tier: a monitor only sees why its view is dead. */
  canRestart: boolean;
  copy?: DeviceInputBlockedCopy;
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
            {restarting ? copy.restarting : copy.restart}
          </Button>
        )
      }
    >
      {copy.message}
    </Banner>
  );
}
