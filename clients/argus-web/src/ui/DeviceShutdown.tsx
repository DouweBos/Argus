/** Shuts a simulator or emulator down after asking, naming an agent that uses it. */

import { useState } from "react";
import { Banner, Button, ConfirmDialog, Icons } from "@argus/peacock";
import { describeError } from "@argus/client-core";
import type { RemotePlatform } from "../lib/protocol";
import { useDevicesStore } from "../stores/devices";

export function DeviceShutdown({
  deviceId,
  platform,
  name,
  onShutDown,
}: {
  deviceId: string;
  platform: RemotePlatform;
  name: string;
  onShutDown?: () => void;
}) {
  const refreshDevices = useDevicesStore((s) => s.refreshDevices);
  const shutdownDevice = useDevicesStore((s) => s.shutdownDevice);
  const device = useDevicesStore((s) =>
    s.devices.find((d) => d.id === deviceId && d.platform === platform),
  );
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The host's last word on whether an agent holds it, for the confirmation.
  const heldByAgent = device?.held_by_agent === true;

  const ask = () => {
    setError(null);
    // Fresh word on whether an agent holds it, for the confirmation to say so.
    refreshDevices({ background: true })
      .catch(() => {})
      .finally(() => setConfirming(true));
  };

  return (
    <>
      <Button
        aria-label="Shut Down"
        title="Shut Down"
        variant="ghost"
        onClick={ask}
      >
        <Icons.StopIcon size={16} />
      </Button>
      {confirming && (
        <ConfirmDialog
          destructive
          confirmLabel="Shut Down"
          title={`Shut down ${name}?`}
          titleId="web-device-shutdown-confirm"
          onCancel={() => {
            setConfirming(false);
            setError(null);
          }}
          onConfirm={() =>
            // The dialog said whether an agent holds it, so the user confirmed that.
            shutdownDevice(
              device ?? {
                id: deviceId,
                platform,
                name,
                booted: true,
                is_tv: false,
                capturing: false,
              },
              heldByAgent,
            )
              .then(() => {
                setConfirming(false);
                onShutDown?.();
              })
              // Stays open with the reason, so a retry is one click.
              .catch((err: unknown) => setError(describeError(err)))
          }
        >
          {error && <Banner tone="error">{error}</Banner>}
          <p>
            {heldByAgent
              ? "An agent is using this device. Shutting it down stops whatever it's running."
              : "Whatever is running on it stops."}
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}
