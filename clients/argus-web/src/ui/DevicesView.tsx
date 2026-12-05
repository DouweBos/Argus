/**
 * Lists the desktop's simulators/emulators. Selecting a running one opens its
 * live screen (DeviceScreen); a shut-down one boots, then opens. Polls
 * `devices.list` on an interval, since there is no server-push channel for
 * the device set.
 */

import { useCallback, useState } from "react";
import {
  AgentRow,
  Banner,
  Button,
  EmptyState,
  Icons,
  SidebarSection,
} from "@argus/peacock";
import { describeError, isEasDevice } from "@argus/client-core";
import type { RemoteDevice, RemotePlatform } from "../lib/protocol";
import { useConnectionStore } from "../stores/connection";
import { bootKey, useDevicesStore } from "../stores/devices";
import { DeviceHostsSection } from "./DeviceHostsSection";
import { useLiveRefresh } from "./useLiveRefresh";

export function DevicesView({
  onOpen,
}: {
  onOpen: (device: RemoteDevice) => void;
}) {
  const connection = useConnectionStore((s) => s.connection);
  const iosSimulators = useConnectionStore(
    (s) => s.hostFeatures.ios_simulators,
  );
  const devices = useDevicesStore((s) => s.devices);
  const refreshDevices = useDevicesStore((s) => s.refreshDevices);
  const bootDevice = useDevicesStore((s) => s.bootDevice);
  const hasControl = useConnectionStore((s) => s.hasControl());
  // Boot keys of the devices this view is booting.
  const [booting, setBooting] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const isBooting = (d: RemoteDevice) =>
    booting.has(bootKey(d)) || d.booting === true;

  // Opens the device once it's up, as the Mac's Boot does.
  const boot = (d: RemoteDevice) => {
    const key = bootKey(d);
    setBooting((s) => new Set(s).add(key));
    setError(null);
    bootDevice(d)
      .then(onOpen)
      .catch((err: unknown) => setError(`${d.name}: ${describeError(err)}`))
      .finally(() =>
        setBooting((s) => {
          const next = new Set(s);
          next.delete(key);

          return next;
        }),
      );
  };
  const running = devices.filter((d) => d.booted);
  const stopped = devices.filter((d) => !d.booted);

  const refresh = useCallback(() => {
    refreshDevices({ background: true }).catch(() => {});
  }, [refreshDevices]);
  useLiveRefresh(connection === "ready", refresh);

  if (devices.length === 0) {
    return (
      <>
        <EmptyState
          icon={<Icons.SimulatorIcon size={22} />}
          title="No devices"
          body={
            iosSimulators
              ? "Simulators and emulators on your computer show up here."
              : "Emulators on your computer show up here."
          }
        />
        <div className="aw-sidebar">
          <DeviceHostsSection />
        </div>
      </>
    );
  }

  return (
    <div className="aw-sidebar">
      {error && (
        <Banner tone="error" onDismiss={() => setError(null)}>
          {error}
        </Banner>
      )}
      <SidebarSection count={devices.length}>Devices</SidebarSection>
      {running.map((d) => (
        <AgentRow
          key={`${d.platform}:${d.id}`}
          name={d.name}
          status={d.capturing ? "running" : "idle"}
          meta={d.capturing ? "live" : platformLabel(d.platform)}
          model={d.capturing ? platformLabel(d.platform) : undefined}
          role="button"
          tabIndex={0}
          style={{ cursor: "pointer" }}
          onClick={() => onOpen(d)}
        />
      ))}
      {stopped.map((d) => (
        <AgentRow
          key={`${d.platform}:${d.id}`}
          name={d.name}
          status={isBooting(d) ? "pending" : "idle"}
          meta={
            // EAS devices start and end through their device host.
            hasControl && !isEasDevice(d.id) ? (
              <Button
                disabled={isBooting(d)}
                size="sm"
                variant="secondary"
                onClick={() => boot(d)}
              >
                {isBooting(d) ? "Booting" : "Boot"}
              </Button>
            ) : (
              "stopped"
            )
          }
          model={platformLabel(d.platform)}
        />
      ))}
      <DeviceHostsSection />
    </div>
  );
}

function platformLabel(platform: RemotePlatform): string {
  return platform === "ios" ? "iOS simulator" : "Android emulator";
}
