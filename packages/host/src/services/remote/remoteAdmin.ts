/**
 * The desktop's remote-access actions that stitch several services together:
 * trust-store edits that must also drop live sockets, pairing with its event
 * fan-out, and the status broadcast.
 */

import {
  getDevice,
  listDevices,
  revokeDevice,
  setDeviceGrants,
  type DeviceGrants,
  type PairedDevice,
} from "@argus/account/deviceStore";
import { revokeMember } from "@argus/account/members";
import { accountStatus } from "@argus/account/status";
import { blockAccountDevice } from "@argus/account/trust";
import { emitHostEvent } from "@argus/host/bus";
import { warn } from "@argus/host/logger";
import { disconnectDevice } from "./gateway";
import { startPairing, type PairingStart } from "./pairing";
import {
  getPublicUrl,
  getRemoteStatus,
  setRemoteStatusListener,
  type RemoteStatus,
} from "./remoteService";

export async function revokeRemoteDevice(
  deviceId: string,
): Promise<RemoteStatus> {
  if ((await getDevice(deviceId))?.source === "account") {
    await blockAccountDevice(deviceId);
    // With a window device this console can take it off the whole account.
    if (accountStatus().device_id) {
      await revokeMember(deviceId).catch((err: unknown) =>
        warn(`[account] removal not recorded: ${String(err)}`),
      );
    }
  }
  await revokeDevice(deviceId);
  disconnectDevice(deviceId);

  return getRemoteStatus();
}

export async function setRemoteDeviceGrants(
  deviceId: string,
  grants: DeviceGrants,
): Promise<PairedDevice[]> {
  await setDeviceGrants(deviceId, grants);
  // The gateway pins capabilities per-connection at handshake time.
  disconnectDevice(deviceId);

  return listDevices();
}

/** Progress arrives as `remote:pairing-*` events. */
export function startRemotePairing(): Promise<PairingStart> {
  return startPairing(getPublicUrl(), {
    onSas: (sas, client) =>
      emitHostEvent("remote:pairing-sas", { sas, client }),
    onPaired: (device) => emitHostEvent("remote:pairing-complete", { device }),
    onError: (message) => emitHostEvent("remote:pairing-error", { message }),
  });
}

/** Push `remote:status` whenever the tunnels, devices or connections change. */
export function installRemoteStatusBroadcast(): void {
  setRemoteStatusListener(() => {
    getRemoteStatus()
      .then((status) => emitHostEvent("remote:status", status))
      .catch(() => {});
  });
}
