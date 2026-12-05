/**
 * One PNG of what a local simulator or emulator shows right now. Best-effort:
 * null when the device is gone, a remote simulator, or the tooling isn't
 * installed. Android devices on a device host are reached through its adb.
 */

import { androidScreencap } from "@argus/device-stream";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const TIMEOUT_MS = 15_000;

export async function iosScreenshot(udid: string): Promise<Buffer | null> {
  const file = path.join(
    tmpdir(),
    `argus-shot-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.png`,
  );
  try {
    await execFileAsync("xcrun", ["simctl", "io", udid, "screenshot", file], {
      timeout: TIMEOUT_MS,
    });

    return await fs.readFile(file);
  } catch {
    return null;
  } finally {
    fs.unlink(file).catch(() => {});
  }
}

async function androidScreenshot(serial: string): Promise<Buffer | null> {
  try {
    const png = await androidScreencap(serial, TIMEOUT_MS);

    return png.length > 0 ? png : null;
  } catch {
    return null;
  }
}

export function devicePng(
  platform: "android" | "ios",
  deviceKey: string,
): Promise<Buffer | null> {
  return platform === "ios"
    ? iosScreenshot(deviceKey)
    : androidScreenshot(deviceKey);
}

export async function deviceScreenshot(
  platform: "android" | "ios",
  deviceKey: string,
): Promise<string | null> {
  const png = await devicePng(platform, deviceKey);

  return png ? png.toString("base64") : null;
}
