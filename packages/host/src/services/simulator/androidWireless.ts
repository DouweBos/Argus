/** Wireless debugging for Android phones, measured; the adb work is in device-stream. */

import {
  connectAndroidWireless,
  disconnectAndroidWireless,
  pairAndroidWireless,
} from "@argus/device-stream";
import { capture } from "../telemetry/telemetry";

async function measured<T>(
  action: "connect" | "disconnect" | "pair",
  run: () => Promise<T>,
): Promise<T> {
  try {
    const result = await run();
    capture("android_wireless", { action, success: true });

    return result;
  } catch (e) {
    capture("android_wireless", { action, success: false });
    throw e;
  }
}

export function pairAndroidPhone(
  address: string,
  pairingCode: string,
): Promise<void> {
  return measured("pair", () => pairAndroidWireless(address, pairingCode));
}

export function connectAndroidPhone(address: string): Promise<string> {
  return measured("connect", () => connectAndroidWireless(address));
}

export function disconnectAndroidPhone(serial: string): Promise<void> {
  return measured("disconnect", () => disconnectAndroidWireless(serial));
}

export { discoverAndroidWireless as discoverAndroidPhones } from "@argus/device-stream";
