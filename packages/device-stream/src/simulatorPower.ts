/**
 * Booting and shutting down a simulator on a machine, tolerating the states
 * simctl reports as errors but aren't (already booted, already shut down).
 */

import type { DeviceMachine } from "./machine";
import { warn } from "@argus/host-kit";
import { type SimctlFailure, describeSimctlFailure } from "./simctlProblems";

/** How long to wait for a freshly booted simulator to finish coming up. */
const BOOT_WAIT_MS = 120_000;

export interface BootOptions {
  /** Told about a real boot failure before its message is thrown. */
  onFailure?: (raw: string, failure: SimctlFailure) => void;
  waitMs?: number;
}

/** Boot and wait until it's usable; throws a readable message when it can't boot. */
export async function bootSimulatorOn(
  machine: DeviceMachine,
  udid: string,
  opts: BootOptions = {},
): Promise<void> {
  try {
    await machine.exec("xcrun", ["simctl", "boot", udid]);
  } catch (e) {
    const msg = String(e);
    // simctl exits non-zero with "Unable to boot device in current state: Booted"
    // when the device is already running — that is not a real error.
    if (!msg.includes("Booted")) {
      const failure = describeSimctlFailure(msg);
      opts.onFailure?.(msg, failure);
      throw failure.message;
    }
  }
  await waitForBoot(machine, udid, opts.waitMs ?? BOOT_WAIT_MS);
}

/**
 * Block until the device reports a finished boot. `simctl boot` returns as
 * soon as the request is accepted, and capture against a half-booted device
 * only ever sees a nil framebuffer surface.
 */
async function waitForBoot(
  machine: DeviceMachine,
  udid: string,
  timeoutMs: number,
): Promise<void> {
  try {
    await machine.exec("xcrun", ["simctl", "bootstatus", udid, "-b"], {
      timeoutMs,
    });
  } catch (e) {
    // bootstatus is advisory — an older runtime may not support `-b`, and the
    // capture loop retries anyway. Don't fail the boot over it.
    warn(`[Simulator] bootstatus failed for ${udid}:`, e);
  }
}

export async function shutdownSimulatorOn(
  machine: DeviceMachine,
  udid: string,
): Promise<void> {
  try {
    await machine.exec("xcrun", ["simctl", "shutdown", udid]);
  } catch (e) {
    const msg = String(e);
    // Already shut down is not a real error.
    if (!msg.includes("Shutdown") && !msg.includes("current state")) {
      throw `Failed to shutdown simulator: ${msg}`;
    }
  }
}

/**
 * Shut down and boot again. The only thing that releases DeviceHub's hold on
 * a simulator — provided DeviceHub is closed first; a restart beside it is
 * claimed again.
 */
export async function rebootSimulatorOn(
  machine: DeviceMachine,
  udid: string,
  opts: BootOptions = {},
): Promise<void> {
  await shutdownSimulatorOn(machine, udid);
  await bootSimulatorOn(machine, udid, opts);
}
