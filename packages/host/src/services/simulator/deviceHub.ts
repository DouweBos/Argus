/**
 * Xcode's DeviceHub claims the iOS simulators it shows. From then on the HID
 * events Argus injects are accepted and silently dropped — video keeps
 * streaming, input is dead — and the claim outlives DeviceHub itself: only a
 * shutdown and boot of the simulator with DeviceHub closed releases it.
 *
 * Nothing in the input path reports the failure, so this infers it: a
 * simulator is blocked when DeviceHub is running, or ran at any point after the
 * simulator booted.
 */

import { LOCAL_SOURCE_ID } from "@argus/device-stream";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { capture } from "../telemetry/telemetry";
import { deviceSourceIdOf } from "./deviceSources";

const execFileAsync = promisify(execFile);

/** Why injected input can't reach a simulator; null when nothing is known to block it. */
export type InputBlocked = "device_hub" | null;

const DEVICE_HUB_BINARY = "DeviceHub.app/Contents/MacOS/DeviceHub";

/** `ps` reports elapsed time to the second, so a boot time is only that precise. */
const BOOT_SLACK_MS = 2000;

/** Several devices poll at once; one `ps` serves them all. */
const SAMPLE_TTL_MS = 1500;

export interface ProcessSample {
  deviceHubRunning: boolean;
  /** When the running DeviceHub started (epoch ms); null when it isn't running. */
  deviceHubStartedAt: number | null;
  /** Boot time (epoch ms) per UDID, from each simulator's launchd_sim. */
  bootedAt: Map<string, number>;
}

/** `ps` etime — `[[dd-]hh:]mm:ss` — in seconds; null when unparseable. */
export function parseEtime(etime: string): number | null {
  const m = /^(?:(?:(\d+)-)?(\d+):)?(\d+):(\d+)$/.exec(etime.trim());
  if (!m) {
    return null;
  }
  const [, days, hours, minutes, seconds] = m;

  return (
    Number(days ?? 0) * 86400 +
    Number(hours ?? 0) * 3600 +
    Number(minutes) * 60 +
    Number(seconds)
  );
}

const LAUNCHD_SIM =
  /launchd_sim .*\/CoreSimulator\/Devices\/([0-9A-F-]{36})\/data\//i;

/** Read `ps -axo etime=,command=` output taken at `now`. */
export function parseProcessTable(stdout: string, now: number): ProcessSample {
  const bootedAt = new Map<string, number>();
  let deviceHubRunning = false;
  let deviceHubStartedAt: number | null = null;
  for (const line of stdout.split("\n")) {
    const m = /^\s*(\S+)\s+(.*)$/.exec(line);
    if (!m) {
      continue;
    }
    const [, etime, command] = m;
    if (command.includes(DEVICE_HUB_BINARY)) {
      deviceHubRunning = true;
      const elapsed = parseEtime(etime);
      deviceHubStartedAt = elapsed === null ? null : now - elapsed * 1000;
      continue;
    }
    const sim = LAUNCHD_SIM.exec(command);
    const elapsed = sim ? parseEtime(etime) : null;
    if (sim && elapsed !== null) {
      bootedAt.set(sim[1].toUpperCase(), now - elapsed * 1000);
    }
  }

  return { deviceHubRunning, deviceHubStartedAt, bootedAt };
}

export interface BlockEvidence {
  /** Null when the simulator isn't booted. */
  bootedAt: number | null;
  /** The latest DeviceHub start Argus has seen, running now or since quit. */
  deviceHubStartedAt: number | null;
}

/**
 * DeviceHub claims the simulators already running when it opens; one booted after it started
 * is free, which is why restarting the simulator fixes it even with DeviceHub still open.
 */
export function decideInputBlocked(evidence: BlockEvidence): InputBlocked {
  const { bootedAt, deviceHubStartedAt } = evidence;
  if (bootedAt === null || deviceHubStartedAt === null) {
    return null;
  }

  return deviceHubStartedAt > bootedAt + BOOT_SLACK_MS ? "device_hub" : null;
}

let latestDeviceHubStart: number | null = null;
let sample: { at: number; value: Promise<ProcessSample> } | null = null;

async function readProcesses(now: number): Promise<ProcessSample> {
  try {
    const { stdout } = await execFileAsync("ps", ["-axo", "etime=,command="], {
      maxBuffer: 16 * 1024 * 1024,
    });

    return parseProcessTable(stdout, now);
  } catch {
    return {
      deviceHubRunning: false,
      deviceHubStartedAt: null,
      bootedAt: new Map(),
    };
  }
}

function sampleProcesses(): Promise<ProcessSample> {
  const now = Date.now();
  if (!sample || now - sample.at > SAMPLE_TTL_MS) {
    sample = { at: now, value: readProcesses(now) };
  }

  return sample.value;
}

/** Whether DeviceHub is running right now. */
export async function isDeviceHubRunning(): Promise<boolean> {
  if (process.platform !== "darwin") {
    return false;
  }

  return (await sampleProcesses()).deviceHubRunning;
}

const blockedUdids = new Set<string>();

/**
 * Whether DeviceHub is holding this simulator's input. Only this Mac's
 * simulators can be checked; a device host's are always null.
 */
export async function simulatorInputBlocked(
  udid: string,
): Promise<InputBlocked> {
  if (
    process.platform !== "darwin" ||
    deviceSourceIdOf(udid) !== LOCAL_SOURCE_ID
  ) {
    return null;
  }
  const processes = await sampleProcesses();
  // Remembered after it quits: its claim outlives it until the simulator restarts.
  if (
    processes.deviceHubStartedAt !== null &&
    (latestDeviceHubStart === null ||
      processes.deviceHubStartedAt > latestDeviceHubStart)
  ) {
    latestDeviceHubStart = processes.deviceHubStartedAt;
  }
  const blocked = decideInputBlocked({
    bootedAt: processes.bootedAt.get(udid.toUpperCase()) ?? null,
    deviceHubStartedAt: latestDeviceHubStart,
  });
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
  latestDeviceHubStart = null;
  sample = null;
  blockedUdids.clear();
}
