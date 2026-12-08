/**
 * The "Runtime Environment" guide: how an agent drives devices with the
 * `conductor` CLI Argus ships. One text, given verbatim to the main agent (in
 * its system prompt) and to every subagent it spawns (via `SubagentStart`).
 */

import type { AttachedDevice } from "./models";
import type {
  AndroidDeviceSession,
  BrowserSession,
  SimulatorReservation,
} from "../../state";
import type { RuntimePlatform } from "../session/models";
import { detectPlatforms } from "../onboarding/argusJson";
import { toolEnabled } from "../tools/state";

export interface RuntimeContext {
  platforms: ReadonlySet<RuntimePlatform>;
  iosReservation: SimulatorReservation | null;
  /** Handed to the agent at spawn, on top of the reservation. */
  attachedDevices: AttachedDevice[];
  androidDevices: AndroidDeviceSession[];
  browserSession: BrowserSession | null;
  browserUrl: string | null;
  /** The macOS apps tool is on, so this Mac's own apps are a device too. */
  macosApps?: boolean;
}

export const CONDUCTOR_GUIDE = [
  "### conductor",
  "",
  "- `conductor` is a CLI that drives the simulators, emulators, browser and macOS apps (like `xcrun simctl`, `adb` and Playwright in one). `conductor workspace info` shows the project's bundle IDs and devices; `conductor <command> --help` lists the options.",
  "- Look: `capture-ui` (screenshot + hierarchy) or `inspect`, whose `@eN` refs `tap-on` accepts. Act: `tap-on` (`--long-press`, `--at x,y`), `input-text`, `swipe`, `scroll-until-visible`, `press-key`, `open-link`, `set-orientation`, `set-permissions`, `gesture`; several steps at once with `run-sequence`. Check: `assert-visible`, `assert-screenshot`.",
  "- Setup: `start-device`, `install-app`, `launch-app`. Diagnose: `logs`, `crashes`, `network logs`, `debug evaluate` (React Native or the web page), `profile`. On an iOS simulator, `launch-app --inject` unlocks `native-*` inspection (real view properties, constraints, live edits). macOS apps work too (`--platform macos`: `menu`, `window`, `press-key cmd+s`).",
  "- The devices below are the user's live views: don't erase or shut them down, don't use `--clear-state` / `--clear-keychain` / `clear-state` (they sign the user out), and never touch another agent's device.",
].join("\n");

/** The guide ships unless device control is off in Tools — app-wide, for this project, or for this agent. */
export function deviceControlEnabled(
  projectTools: { disabled?: string[] } | null | undefined,
  agentDisabled: readonly string[] = [],
): boolean {
  return (
    toolEnabled("device-control") &&
    !(projectTools?.disabled ?? []).includes("device-control") &&
    !agentDisabled.includes("device-control")
  );
}

/** This Mac's apps are offered to agents only while the opt-in macOS apps tool is on everywhere. */
export function macosAppsEnabled(
  projectTools: { disabled?: string[] } | null | undefined,
  agentDisabled: readonly string[] = [],
): boolean {
  return (
    toolEnabled("macos-apps") &&
    !(projectTools?.disabled ?? []).includes("macos-apps") &&
    !agentDisabled.includes("macos-apps")
  );
}

/**
 * The runtimes to describe: an explicit override, else what onboarding
 * detection infers from the repo. A device already attached to the agent
 * always counts.
 */
export function resolveRuntimePlatforms(opts: {
  override?: RuntimePlatform[];
  repoRoot: string;
  hasIosReservation: boolean;
  hasBrowserSession: boolean;
  attachedDevices?: AttachedDevice[];
}): Set<RuntimePlatform> {
  const platforms = new Set<RuntimePlatform>(
    opts.override?.length ? opts.override : detectRepoPlatforms(opts.repoRoot),
  );
  if (opts.hasIosReservation) {
    platforms.add("ios");
  }
  if (opts.hasBrowserSession) {
    platforms.add("web");
  }
  for (const d of opts.attachedDevices ?? []) {
    platforms.add(d.platform);
  }

  return platforms;
}

function detectRepoPlatforms(repoRoot: string): RuntimePlatform[] {
  try {
    return detectPlatforms(repoRoot);
  } catch {
    return [];
  }
}

/** The full guide, or null when the project has no runtime to drive. */
export function buildRuntimeSection(ctx: RuntimeContext): string | null {
  const { platforms } = ctx;
  if (platforms.size === 0 && !ctx.macosApps) {
    return null;
  }
  const lines = [
    "## Runtime Environment",
    "",
    "The user watches this project's simulators, emulators and browser next to the chat.",
    "",
    CONDUCTOR_GUIDE,
  ];
  if (platforms.has("ios")) {
    lines.push(
      "",
      ...iosLines(
        ctx.iosReservation,
        ctx.attachedDevices.filter((d) => d.platform === "ios"),
      ),
    );
  }
  if (platforms.has("tvos")) {
    lines.push(
      "",
      "### tvOS simulator",
      "",
      "Find the booted tvOS simulator with `conductor list-devices` and target it with `--device <udid>`.",
    );
  }
  if (platforms.has("android")) {
    lines.push(
      "",
      ...androidLines(
        ctx.androidDevices,
        ctx.attachedDevices.filter((d) => d.platform === "android"),
      ),
    );
  }
  if (platforms.has("ios") || platforms.has("android")) {
    lines.push(
      "",
      "React Native: `conductor metro reload` after JS edits (no native rebuild); `conductor debug evaluate '<expr>'`, `conductor debug component-tree` and `conductor network logs` for the running app.",
    );
  }
  if (platforms.has("web")) {
    lines.push("", ...webLines(ctx.browserSession, ctx.browserUrl));
  }
  if (ctx.macosApps) {
    lines.push("", ...MACOS_APP_LINES);
  }

  return lines.join("\n");
}

function attachedLine(d: AttachedDevice): string {
  return `- **${d.name}**: \`conductor <command> --device ${d.id}\``;
}

function iosLines(
  reservation: SimulatorReservation | null,
  attached: AttachedDevice[],
): string[] {
  const head = [
    attached.length > 0 ? "### iOS simulators" : "### iOS simulator",
    "",
  ];
  const lines: string[] = [];
  if (reservation) {
    lines.push(
      `Your simulator is **${reservation.deviceName}** (UDID \`${reservation.udid}\`, also \`$CONDUCTOR_IOS_DEVICE_ID\`), reserved for this agent. \`conductor\` targets it when you pass no \`--device\`.`,
    );
  } else if (attached.length === 0) {
    lines.push(
      "A simulator is reserved for you the first time you run `conductor` without `--device` — you don't need `start-device` for it.",
    );
  }
  lines.push(
    "A simulator you create yourself (`conductor start-device --name <name>`) is deleted with this session.",
  );
  if (attached.length > 0) {
    lines.push(
      reservation
        ? "Also yours, for this run — always pass `--device`:"
        : `Yours for this run — \`conductor\` without \`--device\` targets **${attached[0].name}**:`,
      ...attached.map(attachedLine),
    );
  }
  const fallback = attached.at(0);
  const named = reservation
    ? { name: reservation.deviceName, udid: reservation.udid }
    : fallback && { name: fallback.name, udid: fallback.id };
  if (named) {
    lines.push(
      `Tools outside conductor must name a device, or they install on whichever simulator booted first and collide with other agents: \`pnpm ios --device "${named.name}"\`, \`xcodebuild -destination 'id=${named.udid}'\`.`,
    );
  }

  return [...head, ...lines];
}

function androidLines(
  devices: AndroidDeviceSession[],
  attached: AttachedDevice[],
): string[] {
  const head = ["### Android emulator", ""];
  const shared = devices.filter(
    (d) => !attached.some((a) => a.id === d.serial),
  );
  if (shared.length === 0 && attached.length === 0) {
    return [
      ...head,
      "Find a booted device with `conductor list-devices` and target it with `--device <serial>`.",
    ];
  }

  return [
    ...head,
    ...(attached.length > 0
      ? ["Yours for this run:", ...attached.map(attachedLine)]
      : []),
    ...(attached.length > 0 && shared.length > 0
      ? ["Also open in Argus:"]
      : []),
    ...shared.map(
      (d) =>
        `- **${d.deviceName}** (${d.type}): \`conductor <command> --device ${d.serial}\``,
    ),
  ];
}

const MACOS_APP_LINES = [
  "### macOS apps",
  "",
  'Apps on this Mac are one device, `--device macos` (`conductor list-devices` shows it as this Mac). `conductor launch-app <bundle-id> --device macos` opens or brings up an app and makes it the one conductor drives; `window list` / `window focus <title>` pick its window, `menu "File > Save"` clicks its menu bar, and coordinates are relative to that window. The user can watch the window live under macOS Apps in the runtime panel.',
  "These are the user's real apps and documents: don't quit, reset or delete anything you didn't open yourself.",
];

function webLines(
  session: BrowserSession | null,
  browserUrl: string | null,
): string[] {
  const at = browserUrl ? ` at **${browserUrl}**` : "";
  const intro = session
    ? `A browser view${at} is attached to this session; "the page" or "the site" means it.`
    : `No browser view is open yet — the user can open one in the runtime panel${browserUrl ? ` (defaults to **${browserUrl}**)` : ""}.`;

  return [
    "### Web browser",
    "",
    intro,
    "Target it with `--device web`: Argus wires that to the session's webview over CDP, so no separate window opens. `set-viewport --preset mobile|tablet|desktop` for responsive checks, `take-screenshot --full-page` for the whole document. If the webview reloads, run `conductor daemon-stop --device web` once to reconnect.",
  ];
}
