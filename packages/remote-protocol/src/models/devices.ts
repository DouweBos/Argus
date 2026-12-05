import { z } from "zod";

/** Why a simulator can't boot as it is: its data folder is gone, or its runtime. */
export const SimulatorProblemKind = z.enum(["missing_data", "unavailable"]);
export type SimulatorProblemKind = z.infer<typeof SimulatorProblemKind>;

export const SimulatorProblem = z.object({
  kind: SimulatorProblemKind,
  /** One short sentence, ready to show. */
  message: z.string(),
});
export type SimulatorProblem = z.infer<typeof SimulatorProblem>;

/** A discovered iOS simulator device. */
export const SimulatorDevice = z.object({
  booted: z.boolean(),
  /** Device host (another Mac over SSH) it runs on; absent for this machine. */
  deviceHostId: z.string().optional(),
  /** That host's label, for "on <label>" in pickers. */
  deviceHostLabel: z.string().optional(),
  name: z.string(),
  problem: SimulatorProblem.optional(),
  runtime: z.string(),
  udid: z.string(),
});
export type SimulatorDevice = z.infer<typeof SimulatorDevice>;

/** Named hinge poses, matching conductor's vocabulary. */
export const FoldPose = z.enum(["book", "closed", "open", "partial"]);
export type FoldPose = z.infer<typeof FoldPose>;

/** Orientations conductor accepts for iOS. */
export const DeviceOrientation = z.enum([
  "landscapeLeft",
  "landscapeRight",
  "portrait",
  "portraitUpsideDown",
]);
export type DeviceOrientation = z.infer<typeof DeviceOrientation>;

export const FoldState = z.object({
  /** Hinge angle in degrees: 0 is shut, 180 is flat open. */
  angle: z.number(),
  pose: FoldPose,
});
export type FoldState = z.infer<typeof FoldState>;

/** The panel currently being captured, and how its contents are rotated. */
export const DisplayInfo = z.object({
  /** Framebuffer height in pixels, before rotation. */
  height: z.number(),
  /** Clockwise degrees the view must rotate the stream by to sit upright. */
  rotation: z.literal([0, 90, 180, 270]),
  /** CoreSimulator screen ID — changes when a fold lights the other panel. */
  screenID: z.number(),
  /** Framebuffer width in pixels, before rotation. */
  width: z.number(),
});
export type DisplayInfo = z.infer<typeof DisplayInfo>;

export const SimulatorDeviceState = z.object({
  /** Null while nothing is being captured. */
  display: DisplayInfo.nullable(),
  /** Null on devices with no hinge, which is every simulator but the Duo. */
  fold: FoldState.nullable(),
  /**
   * Why injected touches, buttons and keys can't reach the device, though the
   * video still streams. `device_hub`: Xcode's DeviceHub claimed it, and holds
   * it until DeviceHub is closed and the simulator restarted. Null when nothing
   * is known to block it.
   */
  inputBlocked: z.literal("device_hub").nullable(),
  orientation: DeviceOrientation,
  udid: z.string(),
});
export type SimulatorDeviceState = z.infer<typeof SimulatorDeviceState>;

export const DeviceInputEndpoint = z.object({
  device: z.string(),
  inputPort: z.number(),
  platform: z.string(),
  /** ws://127.0.0.1:<inputPort>/input */
  url: z.string(),
});
export type DeviceInputEndpoint = z.infer<typeof DeviceInputEndpoint>;

export const AndroidDevice = z.object({
  /** AVD name (only for emulators — used to boot). Null for physical devices. */
  avdName: z.string().nullable(),
  /** Device host (another machine over SSH) it runs on; absent for this machine. */
  deviceHostId: z.string().optional(),
  /** That host's label, for "on <label>" in pickers. */
  deviceHostLabel: z.string().optional(),
  /** Android TV form factor (Chromecast / leanback) — dpad-driven, not touch. */
  isTv: z.boolean(),
  name: z.string(),
  online: z.boolean(),
  serial: z.string(),
  type: z.enum(["emulator", "physical"]),
  /** Reached over Wi-Fi (wireless debugging) rather than USB. */
  wireless: z.boolean(),
});
export type AndroidDevice = z.infer<typeof AndroidDevice>;

/** A phone advertising wireless debugging over mDNS. */
export const AndroidWirelessService = z.object({
  /** mDNS instance name, e.g. `adb-R58M12345AB-AbCdEf`. */
  name: z.string(),
  /** `pairing` while the phone shows its pairing code, `connect` once it can be connected. */
  kind: z.enum(["connect", "pairing"]),
  /** `host:port` to pair with or connect to. */
  address: z.string(),
});
export type AndroidWirelessService = z.infer<typeof AndroidWirelessService>;

export const AndroidWirelessDiscovery = z.object({
  /** False when adb's mDNS daemon is unavailable; addresses are typed instead. */
  available: z.boolean(),
  services: z.array(AndroidWirelessService),
});
export type AndroidWirelessDiscovery = z.infer<typeof AndroidWirelessDiscovery>;

export const DevicePlatform = z.enum(["android", "ios", "web"]);
export type DevicePlatform = z.infer<typeof DevicePlatform>;

export const DeviceInfo = z.object({
  /** Agent that owns this device, if any. */
  agentId: z.string().nullable(),
  /** Stable key used for conductor log bucketing: UDID, serial, or browser deviceId. */
  deviceKey: z.string(),
  /** Label of the device host it runs on; absent for this machine. */
  deviceHostLabel: z.string().optional(),
  name: z.string(),
  /** True if the device is booted/online. */
  online: z.boolean(),
  platform: DevicePlatform,
  /** iOS only: why the simulator can't boot as it is. */
  problem: SimulatorProblem.optional(),
  /** Android only: a phone reached over Wi-Fi (wireless debugging). */
  wireless: z.boolean().optional(),
  /** Repo root of the owning session. */
  repoRoot: z.string().nullable(),
  /** Key used when talking to pool/stream APIs for this device. */
  reservationKey: z.string(),
  /** True if the device is currently reserved by an agent. */
  reserved: z.boolean(),
  /** iOS runtime string (e.g. "iOS 18.0"). Empty for other platforms. */
  runtime: z.string().optional(),
  /** Session the owning agent belongs to. */
  sessionId: z.string().nullable(),
  /** Absolute path of the owning session. */
  sessionPath: z.string().nullable(),
});
export type DeviceInfo = z.infer<typeof DeviceInfo>;

export const ConductorLogKind = z.enum(["cli", "http"]);
export type ConductorLogKind = z.infer<typeof ConductorLogKind>;

export const ConductorLogEntry = z.object({
  /** Argv for cli, or JSON body for http. */
  args: z.string(),
  /** Command or HTTP path. */
  command: z.string(),
  /** UDID for iOS sims, serial for Android, conductor deviceId for web browsers. */
  deviceKey: z.string(),
  /** Milliseconds the call took. */
  durationMs: z.number(),
  error: z.string().optional(),
  id: z.number(),
  kind: ConductorLogKind,
  ok: z.boolean(),
  /** Truncated stdout / response body. */
  output: z.string().optional(),
  ts: z.number(),
});
export type ConductorLogEntry = z.infer<typeof ConductorLogEntry>;

export const InjectionProbe = z.object({
  /** Foreground app bundle id, or null when on the home screen / unknown. */
  foregroundApp: z.string().nullable(),
  /** The in-process server answered `native-ping` — ready to inspect. */
  injected: z.boolean(),
  /** True when nothing inspectable is foregrounded (SpringBoard / home screen). */
  isSpringboard: z.boolean(),
  /** Why the app can't be relaunched with inspection here, or null. */
  injectUnavailableReason: z.string().nullable(),
});
export type InjectionProbe = z.infer<typeof InjectionProbe>;

export const InstalledApp = z.object({
  bundleId: z.string(),
  name: z.string(),
});
export type InstalledApp = z.infer<typeof InstalledApp>;

export const InspectionAck = z.object({ ok: z.boolean() });
export type InspectionAck = z.infer<typeof InspectionAck>;

export const NodeProps = z.object({
  class: z.string().optional(),
  id: z.string().optional(),
  isFabric: z.boolean().optional(),
  note: z.string().optional(),
  props: z.record(z.string(), z.unknown()).nullish(),
  rawProps: z.record(z.string(), z.unknown()).nullish(),
  status: z.string().optional(),
});
export type NodeProps = z.infer<typeof NodeProps>;

/** A running debug-panel conductor stream. */
export const DebugStreamInfo = z.object({
  command: z.string(),
  deviceKey: z.string(),
  streamId: z.string(),
});
export type DebugStreamInfo = z.infer<typeof DebugStreamInfo>;

export const DebugCommandResult = z.object({
  durationMs: z.number(),
  error: z.string().optional(),
  ok: z.boolean(),
  stderr: z.string().optional(),
  stdout: z.string(),
});
export type DebugCommandResult = z.infer<typeof DebugCommandResult>;

/** Where a device host stood the last time Argus reached for it. */
export const DeviceHostStatus = z.enum(["connected", "unknown", "unreachable"]);
export type DeviceHostStatus = z.infer<typeof DeviceHostStatus>;

/** Another Mac whose simulators Argus streams over SSH. */
export const DeviceHost = z.object({
  /** Last failure, ready to show; null after a success. */
  error: z.string().nullable(),
  id: z.string(),
  identityFile: z.string().nullable(),
  label: z.string(),
  port: z.number().nullable(),
  status: DeviceHostStatus,
  /** SSH config alias or `user@host`. */
  target: z.string(),
});
export type DeviceHost = z.infer<typeof DeviceHost>;

export const DeviceHostInput = z.object({
  identityFile: z.string().nullish(),
  label: z.string().nullish(),
  port: z.number().nullish(),
  target: z.string(),
});
export type DeviceHostInput = z.infer<typeof DeviceHostInput>;

/** Why a device host can't be used. */
export const DeviceHostFailure = z.enum([
  "auth",
  "host_key",
  "invalid_config",
  "no_xcode",
  "not_macos",
  "timeout",
  "unknown",
  "unreachable",
  "unsupported_arch",
]);
export type DeviceHostFailure = z.infer<typeof DeviceHostFailure>;

export const DeviceHostTestResult = z.object({
  /** adb found there, so its Android emulators and devices can be used. */
  android: z.boolean().optional(),
  arch: z.string().nullable(),
  failure: DeviceHostFailure.nullable(),
  /** An Apple silicon Mac with Xcode, so its iOS simulators can be used. */
  ios: z.boolean().optional(),
  macosVersion: z.string().nullable(),
  /** One sentence, ready to show. */
  message: z.string(),
  ok: z.boolean(),
});
export type DeviceHostTestResult = z.infer<typeof DeviceHostTestResult>;

/** Where an EAS host's Expo credential came from. */
export const ExpoCredentialSource = z.enum(["settings", "env", "eas-login"]);
export type ExpoCredentialSource = z.infer<typeof ExpoCredentialSource>;

/**
 * Cloud simulators from EAS Simulator. Every session bills the Expo account
 * until it stops, so each host bounds them. The token itself never leaves the
 * host: `hasToken` says whether one is saved.
 */
export const EasDeviceHost = z.object({
  /** EAS project sessions run under; null uses the account's only project. */
  appId: z.string().nullable(),
  /** Last failure, ready to show; null after a success. */
  error: z.string().nullable(),
  hasToken: z.boolean(),
  id: z.string(),
  idleMinutes: z.number(),
  label: z.string(),
  maxConcurrentSessions: z.number(),
  maxSessionMinutes: z.number(),
  /** Sessions this host has running or starting right now. */
  runningSessions: z.number(),
});
export type EasDeviceHost = z.infer<typeof EasDeviceHost>;

export const EasDeviceHostInput = z.object({
  appId: z.string().nullish(),
  idleMinutes: z.number().nullish(),
  label: z.string().nullish(),
  maxConcurrentSessions: z.number().nullish(),
  maxSessionMinutes: z.number().nullish(),
  /** Absent or null keeps the saved token; "" clears it. */
  token: z.string().nullish(),
});
export type EasDeviceHostInput = z.infer<typeof EasDeviceHostInput>;

/** Who an Expo credential signs in as, and the projects it can run sessions under. */
export const EasAccount = z.object({
  apps: z.array(z.object({ fullName: z.string(), id: z.string() })),
  credentialSource: ExpoCredentialSource,
  signedInAs: z.string(),
});
export type EasAccount = z.infer<typeof EasAccount>;
