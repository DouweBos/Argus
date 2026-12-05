/**
 * What `adb devices` and `emulator -list-avds` say on one machine, as the
 * devices a picker shows. Ids are qualified by the caller, so a device host's
 * serials can't collide with this Mac's.
 */

import type { AndroidDevice } from "./android";
import type { AndroidMachine } from "./android-machine";
import { isWirelessSerial } from "./android-wireless-parse";

/** A wedged device can leave `adb shell` hanging; the listing must still answer. */
export const PROBE_TIMEOUT_MS = 5_000;

/** Cached `ro.build.characteristics` TV check per device id (hardware is static). */
const tvById = new Map<string, boolean>();

async function resolveIsTv(
  android: AndroidMachine,
  serial: string,
  id: string,
): Promise<boolean> {
  const cached = tvById.get(id);
  if (cached !== undefined) {
    return cached;
  }
  try {
    const stdout = await android.adb(
      ["-s", serial, "shell", "getprop", "ro.build.characteristics"],
      PROBE_TIMEOUT_MS,
    );
    const isTv = stdout.toLowerCase().includes("tv");
    tvById.set(id, isTv);

    return isTv;
  } catch {
    // Unreachable device — assume not a TV; don't cache so we retry later.
    return false;
  }
}

/** Parse `adb devices -l`, unqualified and without AVD names or form factor. */
export function parseAdbDevices(stdout: string): AndroidDevice[] {
  const devices: AndroidDevice[] = [];
  for (const line of stdout.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("List of") || trimmed.startsWith("*")) {
      continue;
    }
    const parts = trimmed.split(/\s+/);
    if (parts.length < 2) {
      continue;
    }
    const serial = parts[0];
    let name = serial;
    for (const part of parts.slice(2)) {
      if (part.startsWith("model:")) {
        name = part.slice(6).replace(/_/g, " ");
      }
    }
    const isEmulator =
      serial.startsWith("emulator-") || serial.startsWith("localhost:");
    devices.push({
      avdName: null,
      name,
      online: parts[1] === "device",
      serial,
      type: isEmulator ? "emulator" : "physical",
      isTv: false,
      wireless: !isEmulator && isWirelessSerial(serial),
    });
  }

  return devices;
}

/** Connected devices, with running emulators' AVD names and TV form factor. */
export async function listAdbDevicesOn(
  android: AndroidMachine,
  qualify: (serial: string) => string,
  timeoutMs?: number,
): Promise<AndroidDevice[]> {
  let stdout: string;
  try {
    stdout = await android.adb(["devices", "-l"], timeoutMs);
  } catch {
    return [];
  }
  const devices = parseAdbDevices(stdout);
  await Promise.all(
    devices
      .filter((d) => d.online)
      .map(async (d) => {
        d.isTv = await resolveIsTv(android, d.serial, qualify(d.serial));
        if (d.type !== "emulator") {
          return;
        }
        try {
          const out = await android.adb(
            ["-s", d.serial, "emu", "avd", "name"],
            PROBE_TIMEOUT_MS,
          );
          const avdName = out.split("\n")[0].trim();
          if (avdName && avdName !== "OK") {
            d.avdName = avdName;
            d.name = avdName.replace(/[_.]/g, " ");
          }
        } catch {
          // Could not resolve AVD name — keep serial-based name
        }
      }),
  );

  return devices;
}

/**
 * Running devices plus AVDs that aren't running, online first. Serials and AVD
 * names come back qualified.
 */
export async function listAndroidDevicesOn(
  android: AndroidMachine,
  qualify: (serial: string) => string,
  host?: { hostId: string; label: string },
  timeoutMs?: number,
): Promise<AndroidDevice[]> {
  const [running, avds] = await Promise.all([
    listAdbDevicesOn(android, qualify, timeoutMs),
    android.listAvds().catch(() => [] as string[]),
  ]);
  const runningAvds = new Set(running.flatMap((d) => d.avdName ?? []));
  const devices: AndroidDevice[] = [
    ...running,
    ...avds
      .filter((avd) => !runningAvds.has(avd))
      .map((avd) => ({
        avdName: avd,
        name: avd.replace(/[_.]/g, " "),
        online: false,
        serial: `avd:${avd}`,
        type: "emulator" as const,
        isTv: false,
        wireless: false,
      })),
  ].map((d) => ({
    ...d,
    serial: qualify(d.serial),
    avdName: d.avdName === null ? null : qualify(d.avdName),
    ...(host ? { deviceHostId: host.hostId, deviceHostLabel: host.label } : {}),
  }));

  return devices.sort((a, b) => {
    if (a.online !== b.online) {
      return a.online ? -1 : 1;
    }

    return a.name.localeCompare(b.name);
  });
}
