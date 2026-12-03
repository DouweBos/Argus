/**
 * Argus's half of the gateway server (`@argus/gateway`'s `server.ts`): who may
 * connect (QR-paired devices, then account devices, then huddle guests while a
 * room is open) and the `DeviceConnection` each socket gets.
 */

import type { PairedDevice } from "@argus/account/deviceStore";
import { updateLastSeen } from "@argus/account/deviceStore";
import { resolveGatewayDevice } from "@argus/account/gatewayTrust";
import { syncSoon } from "@argus/account/lifecycle";
import { currentState } from "@argus/account/trust";
import { configureGatewayServer } from "@argus/gateway";
import { capture } from "../telemetry/telemetry";
import {
  DeviceConnection,
  addConnection,
  createGuestConnection,
  removeConnection,
} from "./gateway";
import { hasOpenRooms } from "./huddle";

export {
  allowHostedWebOrigin,
  HOST_KEY_PATH,
  isAllowedOrigin,
  isGatewayOnLan,
  setOutsideHttpHandler,
  setPairingHandler,
  startLocalGateway,
  stopLocalGateway,
  type HandshakeRate,
  type LocalGatewayOpts,
  type OutsideHttpHandler,
  type PairingSocketHandler,
} from "@argus/gateway";

/**
 * How long a guest socket may sit without presenting a room token. Unknown
 * keys are only accepted at all while a room is open, and this stops one
 * parking on the tunnel once it is.
 */
const HUDDLE_JOIN_TIMEOUT_MS = 30_000;

/** Device id → day it last reported a connection, so the event fires once a day. */
const connectionReported = new Map<string, string>();

function reportConnection(device: PairedDevice): void {
  const day = new Date().toISOString().slice(0, 10);
  if (connectionReported.get(device.device_id) === day) {
    return;
  }
  connectionReported.set(device.device_id, day);
  const member = currentState()?.members[device.device_id]?.member;
  capture("remote_connection_opened", {
    trust: device.source === "account" ? "account" : "paired",
    hosted_web: member?.role === "device" && member.kind === "web",
  });
}

configureGatewayServer<PairedDevice>({
  resolveDevice: resolveGatewayDevice,
  acceptsGuests: hasOpenRooms,
  connect: (device, clientPub, session, send) =>
    device
      ? new DeviceConnection(device, session, send)
      : createGuestConnection(clientPub, session, send),
  connected: (device, conn, closeUnless) => {
    addConnection(conn as DeviceConnection);
    if (device) {
      updateLastSeen(device.device_id, Date.now()).catch(() => {});
      reportConnection(device);
      if (device.source === "account") {
        syncSoon();
      }
    } else {
      closeUnless(
        HUDDLE_JOIN_TIMEOUT_MS,
        () => !(conn as DeviceConnection).isUnjoinedGuest(),
      );
    }
  },
  disconnected: (conn) => removeConnection(conn as DeviceConnection),
});
