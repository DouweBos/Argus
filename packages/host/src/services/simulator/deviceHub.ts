/**
 * DeviceHub's hold on this Mac's simulators (detected in `@argus/device-stream`),
 * plus the telemetry of it coming and going.
 */

import {
  type InputBlocked,
  LOCAL_SOURCE_ID,
  deviceHubInputBlocked,
  resetDeviceHubObservations as resetObservations,
} from "@argus/device-stream";
import { capture } from "../telemetry/telemetry";
import { deviceSourceIdOf } from "./deviceSources";

export type { InputBlocked } from "@argus/device-stream";

const blockedUdids = new Set<string>();

/**
 * Whether DeviceHub is holding this simulator's input. Only this Mac's
 * simulators can be checked; a device host's are always null.
 */
export async function simulatorInputBlocked(
  udid: string,
): Promise<InputBlocked> {
  if (deviceSourceIdOf(udid) !== LOCAL_SOURCE_ID) {
    return null;
  }
  const blocked = await deviceHubInputBlocked(udid);
  noteTransition(udid, blocked);

  return blocked;
}

function noteTransition(udid: string, blocked: InputBlocked): void {
  if (blocked && !blockedUdids.has(udid)) {
    blockedUdids.add(udid);
    capture("simulator_input_blocked", {
      action: "detected",
      still_blocked: true,
    });
  } else if (!blocked && blockedUdids.delete(udid)) {
    capture("simulator_input_blocked", {
      action: "cleared",
      still_blocked: false,
    });
  }
}

/** Test seam: forget what was observed. */
export function resetDeviceHubObservations(): void {
  resetObservations();
  blockedUdids.clear();
}
