/** Typing text into an iOS simulator or Android device, measured the same way for both. */

import { androidText, isAsciiTypeable, planText } from "@argus/device-stream";
import { capture } from "../telemetry/telemetry";
import { type TextMethod, simulatorText } from "./iosInput";

/** Where the text came from: typed keys, or the client's clipboard. */
export type DeviceTextVia = "clipboard" | "typing";

async function send(
  platform: "android" | "ios",
  deviceId: string,
  text: string,
): Promise<TextMethod> {
  if (platform === "ios") {
    return simulatorText(deviceId, text);
  }
  await androidText(deviceId, text);

  return planText(text, isAsciiTypeable).some((s) => s.kind === "paste")
    ? "paste"
    : "keys";
}

/**
 * Type arbitrary Unicode on a device. Every keystroke comes through here, so
 * only text that couldn't go in as keys, clipboard pastes and failures count.
 */
export async function typeDeviceText(
  platform: "android" | "ios",
  deviceId: string,
  text: string,
  via: DeviceTextVia = "typing",
): Promise<void> {
  if (text === "") {
    return;
  }
  let method: TextMethod;
  try {
    method = await send(platform, deviceId, text);
  } catch (err) {
    capture("device_text_sent", {
      platform,
      method: "unknown",
      via,
      success: false,
    });
    throw err;
  }
  if (method !== "keys" || via === "clipboard") {
    capture("device_text_sent", { platform, method, via, success: true });
  }
}
