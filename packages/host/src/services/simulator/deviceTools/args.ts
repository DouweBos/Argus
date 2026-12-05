/**
 * Device Tools as argv: what `xcrun simctl` and `adb -s <serial>` get for each
 * action, and how their output reads back. Pure, so every argument is tested.
 */

import type {
  DeviceAppearance,
  DeviceOrientation,
  DevicePermission,
  DeviceTextSize,
  DeviceToolAction,
  DeviceToolRequest,
  DeviceToolState,
} from "@argus/remote-protocol";
import {
  ANDROID_A11Y_SCRIPT,
  androidA11yCalls,
  parseAndroidA11y,
} from "./a11y";

/** adb joins `shell` args into one device-side command line, so ids are checked. */
const APP_ID = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,254}$/;
const URL_SCHEME = /^[A-Za-z][A-Za-z0-9+.-]*:\S+$/;

export function requireAppId(id: string | null): string {
  if (!id) {
    throw "No app is in the foreground.";
  }
  if (!APP_ID.test(id)) {
    throw `Not an app id: ${id}`;
  }

  return id;
}

export function requireUrl(url: string): string {
  const trimmed = url.trim();
  if (!URL_SCHEME.test(trimmed)) {
    throw "Enter a URL with a scheme, like https://example.com or myapp://path.";
  }

  return trimmed;
}

export const IOS_ACTIONS: DeviceToolAction[] = [
  "appearance",
  "text_size",
  "increase_contrast",
  "location",
  "clear_location",
  "permission",
  "terminate_app",
  "relaunch_app",
  "push",
  "open_url",
];

/** simctl privacy has no camera or notifications service. */
export const IOS_PERMISSIONS: DevicePermission[] = [
  "microphone",
  "photos",
  "contacts",
  "calendar",
  "location",
];

export const ANDROID_PERMISSIONS: DevicePermission[] = [
  "camera",
  "microphone",
  "photos",
  "contacts",
  "calendar",
  "location",
  "notifications",
];

/** `adb emu` (mock location) only reaches emulators. */
export function isAndroidEmulator(serial: string): boolean {
  return /^emulator-\d+$/.test(serial);
}

export function androidActions(serial: string): DeviceToolAction[] {
  return [
    "appearance",
    "text_size",
    "reduce_motion",
    ...(isAndroidEmulator(serial) ? (["location"] as const) : []),
    "permission",
    "terminate_app",
    "relaunch_app",
    "open_url",
    "wifi",
    "mobile_data",
  ];
}

const IOS_TEXT_SIZE: Record<DeviceTextSize, string> = {
  small: "extra-small",
  default: "large",
  large: "extra-extra-large",
  extra_large: "accessibility-large",
};

const ANDROID_FONT_SCALE: Record<DeviceTextSize, string> = {
  small: "0.85",
  default: "1.0",
  large: "1.15",
  extra_large: "1.3",
};

const ANDROID_PERMISSION_NAMES: Record<DevicePermission, string[]> = {
  camera: ["android.permission.CAMERA"],
  microphone: ["android.permission.RECORD_AUDIO"],
  photos: [
    "android.permission.READ_MEDIA_IMAGES",
    "android.permission.READ_EXTERNAL_STORAGE",
  ],
  contacts: [
    "android.permission.READ_CONTACTS",
    "android.permission.WRITE_CONTACTS",
  ],
  calendar: [
    "android.permission.READ_CALENDAR",
    "android.permission.WRITE_CALENDAR",
  ],
  location: [
    "android.permission.ACCESS_FINE_LOCATION",
    "android.permission.ACCESS_COARSE_LOCATION",
  ],
  notifications: ["android.permission.POST_NOTIFICATIONS"],
};

const ANDROID_ANIMATION_SCALES = [
  "animator_duration_scale",
  "transition_animation_scale",
  "window_animation_scale",
];

const ANDROID_ROTATION: Record<DeviceOrientation, string> = {
  portrait: "0",
  landscapeLeft: "1",
  portraitUpsideDown: "2",
  landscapeRight: "3",
};

function unsupported(action: string, platform: string): never {
  throw `${action.replace(/_/g, " ")} isn't available on ${platform}.`;
}

/** Plain text becomes the alert; a JSON object goes through untouched. */
export function pushPayload(payload: string): string {
  const trimmed = payload.trim();
  if (trimmed.startsWith("{")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw "The push payload isn't valid JSON.";
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw "The push payload must be a JSON object.";
    }

    return JSON.stringify(parsed);
  }

  return JSON.stringify({ aps: { alert: trimmed } });
}

export interface SimctlCall {
  args: string[];
  stdin?: string;
  /** Failure doesn't fail the action (terminating an app that isn't running). */
  optional?: boolean;
}

/** simctl calls for one action. `app` is the foreground bundle id, when needed. */
export function iosCalls(
  udid: string,
  r: DeviceToolRequest,
  app: () => string,
): SimctlCall[] {
  switch (r.action) {
    case "appearance":
      return [{ args: ["ui", udid, "appearance", r.appearance!] }];
    case "text_size":
      return [
        { args: ["ui", udid, "content_size", IOS_TEXT_SIZE[r.text_size!]] },
      ];
    case "increase_contrast":
      return [
        {
          args: [
            "ui",
            udid,
            "increase_contrast",
            r.enabled ? "enabled" : "disabled",
          ],
        },
      ];
    case "location":
      return [
        {
          args: ["location", udid, "set", `${r.latitude},${r.longitude}`],
        },
      ];
    case "clear_location":
      return [{ args: ["location", udid, "clear"] }];
    case "permission": {
      if (!IOS_PERMISSIONS.includes(r.permission!)) {
        throw `The simulator can't change ${r.permission} access.`;
      }

      return [{ args: ["privacy", udid, r.change!, r.permission!, app()] }];
    }
    case "terminate_app":
      return [{ args: ["terminate", udid, app()] }];
    case "relaunch_app": {
      const id = app();

      return [
        { args: ["terminate", udid, id], optional: true },
        { args: ["launch", udid, id] },
      ];
    }
    case "push":
      return [
        {
          args: ["push", udid, app(), "-"],
          stdin: pushPayload(r.payload!),
        },
      ];
    default:
      return unsupported(r.action, "iOS");
  }
}

export interface AdbCall {
  args: string[];
  optional?: boolean;
}

function shell(...args: string[]): AdbCall {
  return { args: ["shell", ...args] };
}

/**
 * adb calls for one action. For `permission`, every permission is optional:
 * an app declares only some of a group, and one success is enough.
 */
export function androidCalls(
  serial: string,
  r: DeviceToolRequest,
  app: () => string,
): AdbCall[] {
  switch (r.action) {
    case "appearance":
      return [
        shell("cmd", "uimode", "night", r.appearance === "dark" ? "yes" : "no"),
      ];
    case "text_size":
      return [
        shell(
          "settings",
          "put",
          "system",
          "font_scale",
          ANDROID_FONT_SCALE[r.text_size!],
        ),
      ];
    case "reduce_motion":
      return ANDROID_ANIMATION_SCALES.map((key) =>
        shell("settings", "put", "global", key, r.enabled ? "0" : "1"),
      );
    case "location":
      if (!isAndroidEmulator(serial)) {
        throw "Mock location needs an emulator; physical devices don't take it over adb.";
      }

      // `geo fix` takes longitude first.
      return [
        { args: ["emu", "geo", "fix", `${r.longitude}`, `${r.latitude}`] },
      ];
    case "permission": {
      const id = app();

      return ANDROID_PERMISSION_NAMES[r.permission!].flatMap((perm) =>
        r.change === "reset"
          ? [
              { ...shell("pm", "revoke", id, perm), optional: true },
              {
                ...shell(
                  "pm",
                  "clear-permission-flags",
                  id,
                  perm,
                  "user-set",
                  "user-fixed",
                ),
                optional: true,
              },
            ]
          : [{ ...shell("pm", r.change!, id, perm), optional: true }],
      );
    }
    case "terminate_app":
      return [shell("am", "force-stop", app())];
    case "relaunch_app": {
      const id = app();

      return [
        shell("am", "force-stop", id),
        shell(
          "monkey",
          "-p",
          id,
          "-c",
          "android.intent.category.LAUNCHER",
          "1",
        ),
      ];
    }
    case "wifi":
      return [shell("svc", "wifi", r.enabled ? "enable" : "disable")];
    case "mobile_data":
      return [shell("svc", "data", r.enabled ? "enable" : "disable")];
    default:
      return androidA11yCalls(r) ?? unsupported(r.action, "Android");
  }
}

export function androidRotationCalls(
  orientation: DeviceOrientation,
): AdbCall[] {
  return [
    shell("settings", "put", "system", "accelerometer_rotation", "0"),
    shell(
      "settings",
      "put",
      "system",
      "user_rotation",
      ANDROID_ROTATION[orientation],
    ),
  ];
}

// --- Reading state back -----------------------------------------------------

export function parseIosAppearance(out: string): DeviceAppearance | null {
  const v = out.trim();

  return v === "light" || v === "dark" ? v : null;
}

/** simctl's twelve content sizes, bucketed onto the panel's four. */
export function parseIosTextSize(out: string): DeviceTextSize | null {
  const v = out.trim();
  if (v.startsWith("accessibility-")) {
    return "extra_large";
  }
  switch (v) {
    case "extra-small":
    case "small":
    case "medium":
      return "small";
    case "large":
      return "default";
    case "extra-large":
    case "extra-extra-large":
    case "extra-extra-extra-large":
      return "large";
    default:
      return null;
  }
}

export function parseIosContrast(out: string): boolean | null {
  const v = out.trim();

  if (v === "enabled" || v === "disabled") {
    return v === "enabled";
  }

  return null;
}

/** conductor's `foreground-app --json`; SpringBoard is the home screen. */
export function parseConductorForeground(out: string): string | null {
  for (const line of out.trim().split("\n").reverse()) {
    try {
      const parsed = JSON.parse(line) as { status?: string; message?: string };
      const id = parsed.status === "ok" ? parsed.message?.trim() : undefined;
      if (!id || id === "com.apple.springboard" || !APP_ID.test(id)) {
        return null;
      }

      return id;
    } catch {
      continue;
    }
  }

  return null;
}

/** One `adb shell` line reading every value, each after an `@name` marker. */
export const ANDROID_STATE_SCRIPT = [
  "echo @night; cmd uimode night",
  "echo @font; settings get system font_scale",
  "echo @anim; settings get global animator_duration_scale",
  "echo @wifi; settings get global wifi_on",
  "echo @data; settings get global mobile_data",
  "echo @home; cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME",
  "echo @focus; dumpsys window | grep -E 'mCurrentFocus|mFocusedApp'",
  ANDROID_A11Y_SCRIPT,
].join("; ");

function sections(out: string): Map<string, string> {
  const map = new Map<string, string>();
  let key: string | null = null;
  for (const raw of out.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("@")) {
      key = line.slice(1);
      map.set(key, "");
    } else if (key && line) {
      map.set(key, `${map.get(key)}${line}\n`);
    }
  }

  return map;
}

function packageOf(line: string): string | null {
  const match =
    /(?:^|\s)(?:u\d+\s+)?([A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)+)\//.exec(
      line,
    );

  return match?.[1] ?? null;
}

function bucketFontScale(scale: number): DeviceTextSize {
  if (scale < 0.95) {
    return "small";
  }
  if (scale < 1.08) {
    return "default";
  }

  return scale < 1.22 ? "large" : "extra_large";
}

function parseNightMode(out: string): DeviceAppearance | null {
  if (/yes/.test(out)) {
    return "dark";
  }

  return /no/.test(out) ? "light" : null;
}

function flag(v: string | undefined): boolean | null {
  const t = v?.trim();
  if (!t || !/^\d+$/.test(t)) {
    return null;
  }

  // wifi_on is 2 when Wi-Fi stays on through airplane mode.
  return t !== "0";
}

export function parseAndroidState(
  serial: string,
  out: string,
): DeviceToolState {
  const s = sections(out);
  const night = s.get("night") ?? "";
  const fontRaw = s.get("font")?.trim();
  const font = fontRaw === "null" || !fontRaw ? 1 : Number(fontRaw);
  const anim = s.get("anim")?.trim();
  const home = packageOf(` ${(s.get("home") ?? "").trim().split("\n").at(-1)}`);
  const focusLines = (s.get("focus") ?? "").split("\n");
  const focused =
    focusLines
      .filter((l) => l.includes("mCurrentFocus"))
      .map(packageOf)
      .find(Boolean) ??
    focusLines
      .filter((l) => l.includes("mFocusedApp"))
      .map(packageOf)
      .find(Boolean) ??
    null;
  const a11y = parseAndroidA11y(s);

  return {
    supported: [...androidActions(serial), ...a11y.supported],
    permissions: ANDROID_PERMISSIONS,
    appearance: parseNightMode(night),
    text_size: Number.isFinite(font) ? bucketFontScale(font) : null,
    increase_contrast: null,
    reduce_motion:
      anim === undefined || anim === "" || anim === "null"
        ? false
        : Number(anim) === 0,
    foreground_app: focused && focused !== home ? focused : null,
    wifi: flag(s.get("wifi")),
    mobile_data: flag(s.get("data")),
    ...a11y.state,
  };
}
