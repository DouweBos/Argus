/**
 * Booting and shutting devices down for paired clients. The services are the
 * Mac's own (`boot_simulator`, `boot_android_emulator`, `stop_device`); this
 * adds what a client polling the list needs: which boots are under way and
 * why the last one failed.
 */

import { bootAndroidEmulator } from "@argus/device-stream";
import { deviceHolder } from "../agent/agentDevices";
import { stopDevice } from "../conductor/devices";
import { isEasDeviceId } from "../deviceHosts/eas/registry";
import { bootSimulator } from "../simulator/ios";
import { capture } from "../telemetry/telemetry";

type PowerPlatform = "android" | "ios";

/** Long enough for a bad id or missing toolchain to fail, short of a boot. */
const QUICK_FAILURE_MS = 1_500;

const booting = new Set<string>();
const bootErrors = new Map<string, string>();

/**
 * Listed shut-down emulators are `avd:<name>` (`<hostId>~avd:<name>` on a
 * device host); a bare AVD name works too.
 */
export function avdNameOf(deviceId: string): string {
  return deviceId.replace(/^((?:rh[0-9a-f]{8}~)?)avd:/, "$1");
}

/** Android boots are keyed by AVD, since the serial only exists once it runs. */
function bootKey(platform: PowerPlatform, deviceId: string): string {
  return platform === "ios"
    ? `ios:${deviceId}`
    : `android:${avdNameOf(deviceId)}`;
}

function describe(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Whether an agent holds a device, by pool reservation or attachment. */
export function heldByAgent(deviceId: string): boolean {
  return deviceHolder(deviceId) !== null;
}

/** Boot progress for one listed device; ids as `devices.list` reports them. */
export function bootStatus(
  platform: PowerPlatform,
  deviceId: string,
): { booting?: true; boot_error?: string } {
  const key = bootKey(platform, deviceId);
  const error = bootErrors.get(key);

  return {
    ...(booting.has(key) ? { booting: true as const } : {}),
    ...(error ? { boot_error: error } : {}),
  };
}

/**
 * Start a boot and return once it is under way. A failure within the first
 * moments throws; a later one is reported by {@link bootStatus}.
 */
export async function startDeviceBoot(
  platform: PowerPlatform,
  deviceId: string,
): Promise<void> {
  if (isEasDeviceId(deviceId)) {
    throw "Start an EAS Simulator session from its device host instead.";
  }
  const key = bootKey(platform, deviceId);
  if (booting.has(key)) {
    return;
  }
  booting.add(key);
  bootErrors.delete(key);
  const boot =
    platform === "ios"
      ? bootSimulator(deviceId)
      : bootAndroidEmulator(avdNameOf(deviceId)).then(() => undefined);
  let answered = false;
  const settled = boot.then(
    () => {
      booting.delete(key);
      capture("remote_device_power", {
        action: "boot",
        platform,
        success: true,
      });
    },
    (e: unknown) => {
      booting.delete(key);
      capture("remote_device_power", {
        action: "boot",
        platform,
        success: false,
      });
      // The caller already got this one as the request's error.
      if (answered) {
        bootErrors.set(key, describe(e));
      }
      throw e;
    },
  );
  try {
    await Promise.race([
      settled,
      new Promise<void>((resolve) => {
        setTimeout(resolve, QUICK_FAILURE_MS).unref?.();
      }),
    ]);
  } catch (e) {
    throw describe(e);
  } finally {
    answered = true;
  }
  settled.catch(() => undefined);
}

/**
 * Shut a device down. One an agent holds needs `force`, the client's word that
 * the user saw it was in use and confirmed.
 */
export async function shutdownDevice(
  platform: PowerPlatform,
  deviceId: string,
  force: boolean,
): Promise<void> {
  if (isEasDeviceId(deviceId)) {
    throw "End the EAS Simulator session from its device host instead.";
  }
  if (!force && heldByAgent(deviceId)) {
    throw "An agent is using this device. Confirm to shut it down anyway.";
  }
  try {
    await stopDevice(platform, deviceId);
    capture("remote_device_power", {
      action: "shutdown",
      platform,
      success: true,
    });
  } catch (e) {
    capture("remote_device_power", {
      action: "shutdown",
      platform,
      success: false,
    });
    throw describe(e);
  }
}
