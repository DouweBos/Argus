/**
 * Which hardware keyboard layout each iOS simulator reads keys through, and
 * matching it to this Mac's input source when Argus starts driving one.
 */

import {
  type DeviceInput,
  LOCAL_SOURCE_ID,
  applySimKeyboardLayout,
  isUsHardwareLayout,
  localMachine,
} from "@argus/device-stream";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { warn } from "@argus/host/logger";
import { loadAppSettings } from "../appSettings/store";
import { capture } from "../telemetry/telemetry";
import { deviceSourceIdOf } from "./deviceSources";

const execFileAsync = promisify(execFile);

const layoutByUdid = new Map<string, Promise<string | null>>();

/** The device's `hw=` layout, read once and then remembered. */
export function simulatorHardwareLayout(
  udid: string,
  input: DeviceInput,
): Promise<string | null> {
  let layout = layoutByUdid.get(udid);
  if (!layout) {
    layout = (input.hardwareLayout?.() ?? Promise.resolve(null)).catch(
      () => null,
    );
    layoutByUdid.set(udid, layout);
  }

  return layout;
}

export function forgetSimulatorKeyboardLayout(udid: string): void {
  layoutByUdid.delete(udid);
}

/** This Mac's current keyboard layout, e.g. `com.apple.keylayout.German`. */
async function macKeyboardLayout(): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync(
      "defaults",
      [
        "read",
        "com.apple.HIToolbox",
        "AppleCurrentKeyboardLayoutInputSourceID",
      ],
      { timeout: 5000 },
    );

    return stdout.trim() || null;
  } catch {
    return null;
  }
}

/**
 * Give a simulator on this Mac the Mac's keyboard layout, as Simulator.app's
 * "Use the Same Keyboard Language as macOS" does. Best effort: a failure
 * leaves the device's layout as it was.
 */
export function matchSimulatorKeyboardLayout(udid: string): Promise<void> {
  if (
    process.platform !== "darwin" ||
    deviceSourceIdOf(udid) !== LOCAL_SOURCE_ID ||
    loadAppSettings().simulator_match_keyboard_layout === false
  ) {
    return Promise.resolve();
  }
  const match = (async () => {
    const mac = await macKeyboardLayout();
    if (!mac) {
      capture("simulator_keyboard_layout_matched", {
        outcome: "unknown_layout",
        layout: "unknown",
      });

      return null;
    }
    const outcome = await applySimKeyboardLayout(localMachine, udid, mac);
    capture("simulator_keyboard_layout_matched", {
      outcome: outcome.kind,
      layout: isUsHardwareLayout(outcome.hw) ? "us" : "other",
    });

    return outcome.hw;
  })();
  // Text typed meanwhile waits for the layout it will land in.
  layoutByUdid.set(
    udid,
    match.catch(() => null),
  );

  return match.then(
    () => {},
    (err: unknown) => {
      layoutByUdid.delete(udid);
      warn(`[keyboardLayout] matching ${udid} failed: ${String(err)}`);
      capture("simulator_keyboard_layout_matched", {
        outcome: "failed",
        layout: "unknown",
      });
    },
  );
}
