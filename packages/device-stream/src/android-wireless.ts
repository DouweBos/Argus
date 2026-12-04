/**
 * Wireless debugging: `adb pair`, `adb connect`, `adb disconnect` and mDNS
 * discovery. Every argument goes to adb as argv after strict validation.
 */

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { findAdb, forceStopAndroidCapture } from "./android";
import {
  type AndroidWirelessDiscovery,
  parseConnectOutput,
  parseDisconnectOutput,
  parseMdnsCheck,
  parseMdnsServices,
  parsePairingCode,
  parsePairOutput,
  parseWirelessAddress,
  parseWirelessSerial,
} from "./android-wireless-parse";

const execFileAsync = promisify(execFile);

const ADB_TIMEOUT_MS = 20_000;

// ---------------------------------------------------------------------------
// adb
// ---------------------------------------------------------------------------

/** stdout + stderr, whether adb exited 0 or not: its message is what matters. */
async function runAdb(args: string[]): Promise<string> {
  const adb = await findAdb().catch(() => {
    throw "Android SDK not found. Install Android Studio and ensure ANDROID_HOME is set, or add adb to your PATH.";
  });
  try {
    const { stdout, stderr } = await execFileAsync(adb, args, {
      timeout: ADB_TIMEOUT_MS,
    });

    return `${stdout}\n${stderr}`;
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string; killed?: boolean };
    if (e.killed) {
      return "timed out";
    }

    return `${e.stdout ?? ""}\n${e.stderr ?? ""}`;
  }
}

/** Pair with a phone showing "Pair device with pairing code". */
export async function pairAndroidWireless(
  address: string,
  pairingCode: string,
): Promise<void> {
  const target = parseWirelessAddress(address);
  const code = parsePairingCode(pairingCode);
  parsePairOutput(await runAdb(["pair", target, code]));
}

/** Connect to a paired phone; resolves with the serial it gets in `adb devices`. */
export async function connectAndroidWireless(address: string): Promise<string> {
  const target = parseWirelessAddress(address);

  return parseConnectOutput(await runAdb(["connect", target]), target);
}

/** Drop a phone connected over Wi-Fi, stopping its stream first. */
export async function disconnectAndroidWireless(serial: string): Promise<void> {
  const target = parseWirelessSerial(serial);
  forceStopAndroidCapture(target);
  parseDisconnectOutput(await runAdb(["disconnect", target]));
}

/** Phones advertising wireless debugging, or `available: false` without mDNS. */
export async function discoverAndroidWireless(): Promise<AndroidWirelessDiscovery> {
  if (!parseMdnsCheck(await runAdb(["mdns", "check"]))) {
    return { available: false, services: [] };
  }

  return {
    available: true,
    services: parseMdnsServices(await runAdb(["mdns", "services"])),
  };
}
