/**
 * Android device control.
 *
 * Uses adb CLI for device/emulator management and AndroidBridge for
 * screen capture (via scrcpy-server) and input injection.
 */

import type { AndroidCaptureBackend } from "./android-backend";
import type { DeviceMachine } from "./machine";
import { capture, error, log, resolveExecutable } from "@argus/host-kit";
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import * as net from "node:net";
import path from "node:path";
import { AndroidBridge } from "./android-bridge";
import { listAdbDevicesOn, listAndroidDevicesOn } from "./android-list";
import {
  type AndroidMachine,
  type AndroidTarget,
  androidHostProvider,
  androidOn,
  localAndroidMachine,
  resolveAndroidTarget,
} from "./android-machine";
import { androidSdkRoots, androidToolFile } from "./androidSdk";
import { EmulatorGrpcBridge } from "./emulator-grpc-bridge";

/** An Android device with a live capture. */
export interface AndroidDeviceSession {
  serial: string;
  deviceName: string;
  type: "emulator" | "physical";
  captureActive: boolean;
}

/** Live captures by serial. The host's `appState.androidDevices` is this map. */
export const androidCaptureSessions = new Map<string, AndroidDeviceSession>();

/** Active capture backends (emulator gRPC or scrcpy), keyed by serial. */
const backends = new Map<string, AndroidCaptureBackend>();

/**
 * Reference counts per serial. Each holder — the desktop grid tile, the
 * runtime panel, a remote watcher — owns one ref. The backend for a serial is
 * torn down only when its count hits zero, so closing one viewer doesn't kill
 * streams other viewers still need. Mirrors the iOS `captureRefsByUdid` model.
 */
const captureRefsBySerial = new Map<string, number>();

/**
 * In-flight capture spawns, keyed by serial. Guards the non-atomic
 * check-then-spawn in {@link startAndroidCapture} so concurrent starts for the
 * same device share one backend instead of racing to spawn duplicates.
 */
const startInFlightBySerial = new Map<string, Promise<void>>();

/**
 * Per-serial deferred-teardown timers. When the last holder releases its ref,
 * we schedule teardown instead of running it immediately so a quick
 * close/reopen reuses the existing backend.
 */
const pendingTeardownBySerial = new Map<
  string,
  ReturnType<typeof setTimeout>
>();

const TEARDOWN_GRACE_MS = 10 * 60 * 1000;

function cancelPendingTeardown(serial: string): void {
  const timer = pendingTeardownBySerial.get(serial);
  if (timer) {
    clearTimeout(timer);
    pendingTeardownBySerial.delete(serial);
  }
}

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface AndroidDevice {
  /** AVD name (only for emulators — used to boot). Null for physical devices. */
  avdName: string | null;
  name: string;
  online: boolean;
  serial: string;
  type: "emulator" | "physical";
  /** Android TV form factor (Chromecast / leanback) — dpad-driven, not touch. */
  isTv: boolean;
  /** Reached over Wi-Fi (wireless debugging) rather than USB. */
  wireless: boolean;
  /** Device host it runs on; absent for this machine. */
  deviceHostId?: string;
  /** That host's label. */
  deviceHostLabel?: string;
}

// ---------------------------------------------------------------------------
// Binary resolution
// ---------------------------------------------------------------------------

/**
 * Resolve the path to an Android SDK binary: `$ANDROID_HOME/{subdir}`, the
 * platform's default SDK, then PATH.
 */
async function findAndroidBinary(
  binary: string,
  subdir: string,
): Promise<string> {
  for (const root of androidSdkRoots()) {
    const candidate = path.join(root, subdir, androidToolFile(binary));
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  // Fall back to PATH
  const resolved = await resolveExecutable(binary);
  if (resolved) {
    return resolved;
  }

  throw `Could not find '${binary}'. Ensure Android SDK is installed and ANDROID_HOME is set, or add ${binary} to your PATH.`;
}

/** Cached adb path. */
let cachedAdbPath: string | null = null;

export async function findAdb(): Promise<string> {
  if (cachedAdbPath) {
    return cachedAdbPath;
  }
  cachedAdbPath = await findAndroidBinary("adb", "platform-tools");

  return cachedAdbPath;
}

/** Cached emulator path. */
let cachedEmulatorPath: string | null = null;

async function findEmulator(): Promise<string> {
  if (cachedEmulatorPath) {
    return cachedEmulatorPath;
  }
  cachedEmulatorPath = await findAndroidBinary("emulator", "emulator");

  return cachedEmulatorPath;
}

// ---------------------------------------------------------------------------
// Tool availability check
// ---------------------------------------------------------------------------

/**
 * Check whether Android SDK tools (adb) are available.
 *
 * Resolves on success, throws a user-facing message on failure.
 */
export async function checkAndroidTools(): Promise<void> {
  try {
    await findAdb();
  } catch {
    throw "Android SDK not found. Install Android Studio and ensure ANDROID_HOME is set, or add adb to your PATH.";
  }
}

/** This machine's SDK, found the way {@link findAdb} does. */
function localAndroid(): AndroidMachine {
  return localAndroidMachine(async () => ({
    adb: await findAdb(),
    emulator: await findEmulator().catch(() => null),
  }));
}

/** The machine an id (a serial or an AVD name) lives on. */
export function androidTarget(id: string): AndroidTarget {
  return resolveAndroidTarget(id, localAndroid());
}

/** Run `adb -s <serial> …` on the device's own machine; resolves with stdout. */
export async function androidAdb(
  id: string,
  args: string[],
  timeoutMs?: number,
): Promise<string> {
  const { android, serial } = androidTarget(id);

  return android.adb(["-s", serial, ...args], timeoutMs);
}

/** A PNG of the device's screen, wherever it runs. */
export function androidScreencap(
  id: string,
  timeoutMs: number,
): Promise<Buffer> {
  const { android, serial } = androidTarget(id);

  return android.screencap(serial, timeoutMs);
}

// ---------------------------------------------------------------------------
// Device management
// ---------------------------------------------------------------------------

/** How long one device host gets to answer before the list goes without it. */
const REMOTE_LIST_TIMEOUT_MS = 15_000;

/** One host's devices, or none when it doesn't answer in time. */
async function listHostDevices(host: {
  hostId: string;
  label: string;
  machine: DeviceMachine;
}): Promise<AndroidDevice[]> {
  const provider = androidHostProvider();
  if (!provider) {
    return [];
  }
  const listing = listAndroidDevicesOn(
    androidOn(host.machine),
    (serial) => provider.qualify(host.hostId, serial),
    host,
    REMOTE_LIST_TIMEOUT_MS,
  ).catch(() => [] as AndroidDevice[]);
  const timeout = new Promise<AndroidDevice[]>((resolve) => {
    setTimeout(() => resolve([]), REMOTE_LIST_TIMEOUT_MS).unref?.();
  });

  return Promise.race([listing, timeout]);
}

/**
 * List Android devices: connected devices/emulators from `adb devices` plus
 * unbooted AVDs from `emulator -list-avds`, on this machine and every device
 * host. Mirrors the iOS side, where booted and unbooted simulators both show.
 */
export async function listAndroidDevices(): Promise<AndroidDevice[]> {
  const hosts = androidHostProvider()?.listable() ?? [];
  const [local, ...remote] = await Promise.all([
    listAndroidDevicesOn(localAndroid(), (serial) => serial),
    ...hosts.map(listHostDevices),
  ]);

  return [...local, ...remote.flat()];
}

/** This machine's connected devices (no AVDs), for spotting a new emulator. */
function listAdbDevices(): Promise<AndroidDevice[]> {
  return listAdbDevicesOn(localAndroid(), (serial) => serial);
}

/**
 * List available Android Virtual Devices (AVDs) on this machine.
 *
 * Returns AVD names that can be booted with `bootAndroidEmulator()`.
 */
export async function listAvds(): Promise<string[]> {
  return localAndroid()
    .listAvds()
    .catch(() => []);
}

// ---------------------------------------------------------------------------
// Emulator boot
// ---------------------------------------------------------------------------

/** Long-lived emulator process reference (we don't wait for it to exit). */
let emulatorProc: ChildProcess | null = null;

/** Cold boot is slow. */
const BOOT_TIMEOUT_MS = 90_000;

/**
 * Wait until an emulator that wasn't online before shows up in `adb devices`.
 * Returns its serial on its own machine.
 */
async function waitForNewEmulator(
  android: AndroidMachine,
  onlineBefore: Set<string>,
): Promise<string> {
  const startTime = Date.now();
  while (Date.now() - startTime < BOOT_TIMEOUT_MS) {
    await new Promise((r) => setTimeout(r, 2000));
    const current = await listAdbDevicesOn(android, (serial) => serial);
    const newOnline = current.find(
      (d) => d.type === "emulator" && d.online && !onlineBefore.has(d.serial),
    );
    if (newOnline) {
      return newOnline.serial;
    }
  }

  throw "Timed out waiting for emulator to boot (90s)";
}

/**
 * Boot an Android emulator by AVD name — a device host's as `<hostId>~<avd>`,
 * the way it's listed.
 *
 * Returns the emulator's id (e.g. "emulator-5554", qualified on a device host)
 * once the device appears as "online" in `adb devices`.
 *
 * Note: on this machine we intentionally do NOT use `-no-window`. Newer
 * emulators (API 34+) often fail to fully initialize headless — the device
 * stays "offline" in adb because the graphics subsystem never starts. The
 * emulator window can be minimised; Argus provides the mirror.
 *
 * We pass `-grpc <port>` so the emulator exposes a plain (insecure) gRPC
 * endpoint for the EmulatorGrpcBridge. Without it, modern emulators default to
 * TLS+JWT-secured gRPC, which the bridge can't reach (it then falls back to
 * scrcpy).
 */
export async function bootAndroidEmulator(avdName: string): Promise<string> {
  const target = androidTarget(avdName);
  if (target.hostId !== null) {
    const { android, hostId, serial: avd } = target;
    const before = await listAdbDevicesOn(android, (serial) => serial);
    const onlineBefore = new Set(
      before.filter((d) => d.online).map((d) => d.serial),
    );
    await android.launchEmulator(avd.startsWith("avd:") ? avd.slice(4) : avd);
    const serial = await waitForNewEmulator(android, onlineBefore);

    return androidHostProvider()?.qualify(hostId, serial) ?? serial;
  }

  const emulatorPath = await findEmulator();

  // Snapshot currently online emulators so we can detect the new one
  const before = await listAdbDevices();
  const onlineBefore = new Set(
    before.filter((d) => d.online).map((d) => d.serial),
  );

  const grpcPort = await findFreePort();
  emulatorProc = spawn(
    emulatorPath,
    [
      "-avd",
      avdName,
      "-no-audio",
      "-no-boot-anim",
      "-no-snapshot-load",
      "-grpc",
      String(grpcPort),
    ],
    { stdio: "ignore", detached: true, windowsHide: true },
  );
  emulatorProc.unref();

  emulatorProc.on("error", (err) => {
    error("[Android] emulator launch error:", err);
  });

  return waitForNewEmulator(localAndroid(), onlineBefore);
}

/** Find a free TCP port for the emulator's gRPC endpoint. */
function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const port = (srv.address() as net.AddressInfo).port;
      srv.close(() => resolve(port));
    });
    srv.on("error", reject);
  });
}

// ---------------------------------------------------------------------------
// Capture
// ---------------------------------------------------------------------------

/**
 * Start capturing an Android device screen.
 *
 * Emulators on this machine use the emulator's native gRPC API (fast startup,
 * low-latency input); physical devices and everything on a device host use
 * scrcpy-server. Both emit the same android_video_config /
 * android_video_frame IPC events.
 */
export async function startAndroidCapture(serial: string): Promise<void> {
  // A previous holder dropped to zero refs but the grace timer hasn't fired
  // yet — reclaim the backend instead of letting it be torn down.
  cancelPendingTeardown(serial);

  // Fast path: reuse an existing capture, just add a reference.
  if (backends.has(serial)) {
    captureRefsBySerial.set(serial, (captureRefsBySerial.get(serial) ?? 0) + 1);

    return;
  }

  // A spawn is already in flight for this serial — the check above is not
  // atomic across the awaits in spawn, so two near-simultaneous starts (a grid
  // tile mount + a remote watch, or a StrictMode double-invoke) would each
  // spawn a backend and clobber the registry. Join the in-flight spawn.
  const inflight = startInFlightBySerial.get(serial);
  if (inflight) {
    await inflight;
    captureRefsBySerial.set(serial, (captureRefsBySerial.get(serial) ?? 0) + 1);

    return;
  }

  const spawning = spawnAndroidCapture(serial);
  startInFlightBySerial.set(serial, spawning);
  try {
    await spawning;
  } finally {
    startInFlightBySerial.delete(serial);
  }
}

/** Actually spawn the backend + start capture. Serialized per serial by the
 *  in-flight guard in {@link startAndroidCapture}; sets the ref count to 1. */
async function spawnAndroidCapture(id: string): Promise<void> {
  const target = androidTarget(id);
  const devices = await listAdbDevicesOn(target.android, (s) => s);
  const device = devices.find((d) => d.serial === target.serial);
  if (!device) {
    throw `No Android device found with serial ${id}`;
  }

  const backend = await startCaptureBackend(id, device, target);
  backends.set(id, backend);

  androidCaptureSessions.set(id, {
    serial: id,
    deviceName: device.name,
    type: device.type,
    captureActive: true,
  });
  captureRefsBySerial.set(id, 1);
}

/**
 * Pick and start a capture backend. Emulators here try gRPC first and fall
 * back to scrcpy if the gRPC endpoint is unreachable; physical devices and a
 * device host's devices use scrcpy, whose H.264 crosses SSH as it is.
 */
async function startCaptureBackend(
  id: string,
  device: AndroidDevice,
  target: AndroidTarget,
): Promise<AndroidCaptureBackend> {
  if (device.type === "emulator" && target.hostId === null) {
    try {
      const adbPath = await findAdb();
      const grpc = new EmulatorGrpcBridge({ serial: device.serial, adbPath });
      await grpc.start();
      log(`[Android] using emulator gRPC backend for ${device.serial}`);

      return grpc;
    } catch (err) {
      log(
        `[Android] emulator gRPC unavailable (${String(err)}), falling back to scrcpy`,
      );
    }
  }

  const scrcpy = new AndroidBridge({
    id,
    serial: target.serial,
    android: target.android,
  });
  try {
    await scrcpy.start();
  } catch (e) {
    scrcpy.kill();
    if (target.hostId !== null) {
      capture("remote_device_watched", { platform: "android", success: false });
    }
    throw e;
  }
  if (target.hostId !== null) {
    capture("remote_device_watched", { platform: "android", success: true });
  }

  return scrcpy;
}

/**
 * Release one reference to a serial's capture session. If this was the last
 * holder, schedule a deferred teardown — the backend stays alive for {@link
 * TEARDOWN_GRACE_MS} so a re-mounting view (grid toggle, dialog reopen) can
 * reclaim it without respawning. With no serial, force-stops every session
 * immediately (shutdown / global teardown). No-ops if nothing is active.
 */
export function stopAndroidCapture(serial?: string): void {
  if (serial === undefined) {
    for (const s of [...backends.keys()]) {
      forceStopAndroidCapture(s);
    }

    return;
  }

  const refs = captureRefsBySerial.get(serial) ?? 0;
  if (refs > 1) {
    captureRefsBySerial.set(serial, refs - 1);

    return;
  }
  if (refs === 0) {
    return;
  }
  captureRefsBySerial.set(serial, 0);

  cancelPendingTeardown(serial);
  const timer = setTimeout(() => {
    pendingTeardownBySerial.delete(serial);
    forceStopAndroidCapture(serial);
  }, TEARDOWN_GRACE_MS);
  timer.unref?.();
  pendingTeardownBySerial.set(serial, timer);
}

/**
 * Unconditionally stop a serial's capture session, regardless of outstanding
 * references. Used for hard-disconnect flows (Disconnect button, device
 * switch) where the stream should go down immediately.
 */
export function forceStopAndroidCapture(serial: string): void {
  const backend = backends.get(serial);
  if (backend) {
    backend.kill();
    backends.delete(serial);
  }
  androidCaptureSessions.delete(serial);
  captureRefsBySerial.delete(serial);
  cancelPendingTeardown(serial);
}

/** Whether a capture session is currently active (optionally for a serial). */
export function isAndroidCapturing(serial?: string): boolean {
  return serial
    ? (captureRefsBySerial.get(serial) ?? 0) > 0
    : backends.size > 0;
}

/**
 * Disconnect a specific Android device — hard teardown, ignoring refs.
 */
export function disconnectAndroidDevice(serial: string): void {
  forceStopAndroidCapture(serial);
}

// ---------------------------------------------------------------------------
// Input injection
// ---------------------------------------------------------------------------

/**
 * Inject a touch event.
 *
 * `x` and `y` are normalized coordinates in [0.0, 1.0].
 * `eventType`: 0 = Down, 1 = Move, 2 = Up.
 */
export function androidTouch(
  serial: string,
  x: number,
  y: number,
  eventType: number,
): void {
  const backend = backends.get(serial);
  if (!backend) {
    throw "No active Android capture session";
  }

  // Map our event types to Android MotionEvent actions
  const actionMap: Record<number, number> = {
    0: 0, // Down → ACTION_DOWN
    1: 2, // Move → ACTION_MOVE
    2: 1, // Up → ACTION_UP
  };
  const action = actionMap[eventType] ?? 2;
  const pressure = eventType === 2 ? 0 : 1;

  backend.sendTouch(action, x, y, pressure);
}

/**
 * Inject a keyboard event.
 *
 * Uses Android keycodes (AKEYCODE_*), not macOS virtual keycodes.
 */
export function androidKeyboard(
  serial: string,
  keyCode: number,
  metaState: number,
  isDown: boolean,
): void {
  const backend = backends.get(serial);
  if (!backend) {
    throw "No active Android capture session";
  }

  backend.sendKey(isDown ? 0 : 1, keyCode, metaState);
}

/** Text by the capture's own path, one call at a time per device. */
const textQueueBySerial = new Map<string, Promise<void>>();

/**
 * Type arbitrary Unicode. ASCII goes in as keys; the rest is set as the
 * device's clipboard and pasted.
 */
export function androidText(serial: string, text: string): Promise<void> {
  const backend = backends.get(serial);
  if (!backend) {
    throw "No active Android capture session";
  }
  const previous = textQueueBySerial.get(serial) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(() => backend.sendText(text));
  textQueueBySerial.set(serial, next);
  next
    .finally(() => {
      if (textQueueBySerial.get(serial) === next) {
        textQueueBySerial.delete(serial);
      }
    })
    .catch(() => {});

  return next;
}

/**
 * Send a named button press (e.g. "home", "back", "recents").
 *
 * Maps button names to Android keycodes and issues a down + up pair.
 */
export async function androidButton(
  serial: string,
  button: string,
): Promise<void> {
  const backend = backends.get(serial);
  if (!backend) {
    throw "No active Android capture session";
  }

  await backend.sendButton(button);
}
