/**
 * Device Tools: appearance, text size, location, permissions, push and the
 * like for a local simulator (simctl) or an adb device. Shared by the Mac's
 * host commands and the phones' `devices.tool*` gateway methods.
 */

import { androidAdb, deviceAssetPath } from "@argus/device-stream";
import type {
  DeviceOrientation,
  DeviceToolRequest,
  DeviceToolState,
} from "@argus/remote-protocol";
import { execFile } from "node:child_process";
import { execConductor } from "../../conductor/logger";
import { openDeepLink } from "../../conductor/openLink";
import { isRemoteAndroidId } from "../../deviceHosts/android";
import { isRemoteDeviceId } from "../../deviceHosts/deviceId";
import { isEasDeviceId } from "../../deviceHosts/eas/registry";
import { capture } from "../../telemetry/telemetry";
import { devicePng } from "../screenshot";
import { iosA11yArgs, parseIosA11y } from "./a11y";
import {
  type AdbCall,
  ANDROID_STATE_SCRIPT,
  androidCalls,
  androidRotationCalls,
  IOS_ACTIONS,
  IOS_PERMISSIONS,
  iosCalls,
  parseAndroidState,
  parseConductorForeground,
  parseIosAppearance,
  parseIosContrast,
  parseIosTextSize,
  requireAppId,
  requireUrl,
  type SimctlCall,
} from "./args";

export type ToolPlatform = "android" | "ios";

const TIMEOUT_MS = 20_000;

function run(
  bin: string,
  args: string[],
  stdin?: string,
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      bin,
      args,
      { encoding: "utf8", timeout: TIMEOUT_MS, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          reject(String(stderr || err.message).trim());
        } else {
          resolve({ stdout, stderr });
        }
      },
    );
    if (stdin !== undefined) {
      child.stdin?.end(stdin);
    }
  });
}

const simctl = (args: string[], stdin?: string) =>
  run("xcrun", ["simctl", ...args], stdin);

/** adb on the device's own machine, this Mac's or a device host's. */
async function adb(serial: string, args: string[]): Promise<string> {
  try {
    return await androidAdb(serial, args, TIMEOUT_MS);
  } catch (e) {
    throw String(
      (e as { stderr?: string }).stderr || (e as Error).message || e,
    ).trim();
  }
}

/** Android devices on a device host go through its adb; its simulators can't. */
function requireReachable(deviceKey: string): void {
  if (!deviceKey) {
    throw "No device selected.";
  }
  if (isRemoteAndroidId(deviceKey)) {
    return;
  }
  if (isRemoteDeviceId(deviceKey) || isEasDeviceId(deviceKey)) {
    throw "Device tools aren't supported on remote hosts.";
  }
}

async function iosForeground(udid: string): Promise<string | null> {
  try {
    const { stdout } = await execConductor(
      udid,
      ["foreground-app", "--device", udid, "--json"],
      { timeout: TIMEOUT_MS },
    );

    return parseConductorForeground(stdout);
  } catch {
    return null;
  }
}

/** The in-simulator helper's accessibility mode (simctl can't reach these). */
function simA11y(udid: string, args: string[]) {
  return simctl(["spawn", udid, deviceAssetPath("argus-sim-input"), ...args]);
}

async function iosState(udid: string): Promise<DeviceToolState> {
  const read = (what: string) =>
    simctl(["ui", udid, what]).then(
      (r) => r.stdout,
      () => "",
    );
  const [appearance, size, contrast, app, a11yOut] = await Promise.all([
    read("appearance"),
    read("content_size"),
    read("increase_contrast"),
    iosForeground(udid),
    simA11y(udid, ["a11y", "get"]).then(
      (r) => r.stdout,
      () => "",
    ),
  ]);
  const a11y = parseIosA11y(a11yOut);

  return {
    supported: [...IOS_ACTIONS, ...a11y.supported],
    permissions: IOS_PERMISSIONS,
    appearance: parseIosAppearance(appearance),
    text_size: parseIosTextSize(size),
    increase_contrast: parseIosContrast(contrast),
    foreground_app: app,
    wifi: null,
    mobile_data: null,
    ...a11y.state,
  };
}

async function androidState(serial: string): Promise<DeviceToolState> {
  return parseAndroidState(
    serial,
    await adb(serial, ["shell", ANDROID_STATE_SCRIPT]),
  );
}

export async function deviceToolState(
  deviceKey: string,
  platform: ToolPlatform,
): Promise<DeviceToolState> {
  requireReachable(deviceKey);

  return platform === "ios" ? iosState(deviceKey) : androidState(deviceKey);
}

async function runAll<T extends AdbCall | SimctlCall>(
  calls: T[],
  exec: (call: T) => Promise<unknown>,
): Promise<void> {
  const required = calls.some((c) => !c.optional);
  let firstError: unknown = null;
  let succeeded = 0;
  for (const call of calls) {
    try {
      await exec(call);
      succeeded++;
    } catch (e) {
      if (!call.optional) {
        throw e;
      }
      firstError ??= e;
    }
  }
  // All-optional batches (permission groups) need at least one success.
  if (!required && succeeded === 0 && firstError !== null) {
    throw firstError;
  }
}

async function runTool(
  deviceKey: string,
  platform: ToolPlatform,
  request: DeviceToolRequest,
): Promise<void> {
  if (request.action === "open_url") {
    return openDeepLink(deviceKey, requireUrl(request.url!));
  }
  // Only the actions that act on an app pay for finding it.
  let foreground: string | null = null;
  const needsApp = [
    "permission",
    "terminate_app",
    "relaunch_app",
    "push",
  ].includes(request.action);
  if (needsApp) {
    foreground =
      platform === "ios"
        ? await iosForeground(deviceKey)
        : (await androidState(deviceKey)).foreground_app;
  }
  const app = () => requireAppId(foreground);
  const a11yArgs = platform === "ios" ? iosA11yArgs(request) : null;
  if (a11yArgs) {
    await simA11y(deviceKey, a11yArgs);
  } else if (platform === "ios") {
    const calls = iosCalls(deviceKey, request, app);
    await runAll(calls, (c) => simctl(c.args, c.stdin));
  } else {
    const calls = androidCalls(deviceKey, request, app);
    await runAll(calls, (c) => adb(deviceKey, c.args));
  }
}

/** Run one action and read the state back for the panel. */
export async function deviceTool(
  deviceKey: string,
  platform: ToolPlatform,
  request: DeviceToolRequest,
): Promise<DeviceToolState> {
  requireReachable(deviceKey);
  try {
    await runTool(deviceKey, platform, request);
  } catch (e) {
    capture("device_tool_used", {
      action: request.action,
      platform,
      success: false,
    });
    throw typeof e === "string" ? e : String((e as Error)?.message ?? e);
  }
  capture("device_tool_used", {
    action: request.action,
    platform,
    success: true,
  });

  return deviceToolState(deviceKey, platform);
}

/** A PNG of the screen, base64, for the panel's Screenshot. */
export async function deviceToolScreenshot(
  deviceKey: string,
  platform: ToolPlatform,
): Promise<string> {
  requireReachable(deviceKey);
  const png = await devicePng(platform, deviceKey);
  capture("device_tool_used", {
    action: "screenshot",
    platform,
    success: png !== null,
  });
  if (!png) {
    throw "Couldn't take a screenshot of the device.";
  }

  return png.toString("base64");
}

/** Lock an Android device's rotation to an orientation. */
export async function androidSetOrientation(
  serial: string,
  orientation: DeviceOrientation,
): Promise<void> {
  requireReachable(serial);
  try {
    await runAll(androidRotationCalls(orientation), (c) => adb(serial, c.args));
  } catch (e) {
    capture("device_tool_used", {
      action: "rotate",
      platform: "android",
      success: false,
    });
    throw e;
  }
  capture("device_tool_used", {
    action: "rotate",
    platform: "android",
    success: true,
  });
}
