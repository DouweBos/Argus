/**
 * Device Tools' accessibility toggles: VoiceOver, colour filters and friends
 * through `argus-sim-input a11y` inside the simulator (simctl can't set them),
 * TalkBack, bold text and layout bounds through adb. Pure, like args.ts.
 */

import type {
  DeviceColorFilter,
  DeviceToolAction,
  DeviceToolRequest,
  DeviceToolState,
} from "@argus/remote-protocol";

type A11yState = Required<
  Pick<
    DeviceToolState,
    | "bold_text"
    | "button_shapes"
    | "color_filter"
    | "invert_colors"
    | "layout_bounds"
    | "reduce_transparency"
    | "screen_reader"
  >
>;

export const NO_A11Y: A11yState = {
  screen_reader: null,
  color_filter: null,
  invert_colors: null,
  bold_text: null,
  reduce_transparency: null,
  button_shapes: null,
  layout_bounds: null,
};

const COLOR_FILTERS: DeviceColorFilter[] = [
  "none",
  "grayscale",
  "red_green",
  "green_red",
  "blue_yellow",
];

// --- iOS ----------------------------------------------------------------------

/** The helper's key for each on/off action. */
const IOS_TOGGLES: Partial<Record<DeviceToolAction, string>> = {
  screen_reader: "voiceover",
  reduce_motion: "reduce_motion",
  invert_colors: "invert_colors",
  bold_text: "bold_text",
  reduce_transparency: "reduce_transparency",
  button_shapes: "button_shapes",
};

/** argv after the helper's path, or null when the action isn't the helper's. */
export function iosA11yArgs(r: DeviceToolRequest): string[] | null {
  if (r.action === "color_filter") {
    return ["a11y", "set", "color_filter", r.color_filter!];
  }
  const key = IOS_TOGGLES[r.action];

  return key ? ["a11y", "set", key, r.enabled ? "1" : "0"] : null;
}

export interface IosA11y {
  state: A11yState & { reduce_motion: boolean | null };
  /** What the runtime's accessibility libraries let the helper change. */
  supported: DeviceToolAction[];
}

/** The helper's `a11y get` JSON; a key it couldn't resolve reads null. */
export function parseIosA11y(out: string): IosA11y {
  let raw: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(out.trim().split("\n").at(-1) ?? "");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      raw = parsed as Record<string, unknown>;
    }
  } catch {
    // An old helper or no helper: nothing to offer.
  }
  const bool = (key: string) =>
    typeof raw[key] === "boolean" ? (raw[key] as boolean) : null;
  const filter = COLOR_FILTERS.find((f) => f === raw.color_filter) ?? null;
  const supported: DeviceToolAction[] = [];
  for (const [action, key] of Object.entries(IOS_TOGGLES)) {
    if (bool(key) !== null) {
      supported.push(action as DeviceToolAction);
    }
  }
  // Null here is a filter the panel doesn't name (a tint), still changeable.
  if ("color_filter" in raw) {
    supported.push("color_filter");
  }

  return {
    supported,
    state: {
      ...NO_A11Y,
      screen_reader: bool("voiceover"),
      color_filter: filter,
      invert_colors: bool("invert_colors"),
      bold_text: bool("bold_text"),
      reduce_transparency: bool("reduce_transparency"),
      button_shapes: bool("button_shapes"),
      reduce_motion: bool("reduce_motion"),
    },
  };
}

// --- Android ------------------------------------------------------------------

export const TALKBACK_PACKAGE = "com.google.android.marvin.talkback";
export const TALKBACK_SERVICE = `${TALKBACK_PACKAGE}/${TALKBACK_PACKAGE}.TalkBackService`;

/** `font_weight_adjustment` (Bold text) arrived in Android 12. */
const BOLD_TEXT_SDK = 31;
const BOLD_WEIGHT = "300";

/** ActivityManager's SYSPROPS_TRANSACTION: running apps re-read debug.layout. */
const SYSPROPS_TRANSACTION = "1599295570";

// Colour correction and inversion are left out: Android applies them after
// screen capture, so neither shows in Argus's view of the device.

/** Appended to the state script, each value after an `@name` marker. */
export const ANDROID_A11Y_SCRIPT = [
  "echo @sdk; getprop ro.build.version.sdk",
  `echo @talkback; pm path ${TALKBACK_PACKAGE}`,
  "echo @services; settings get secure enabled_accessibility_services",
  "echo @layout; getprop debug.layout",
  "echo @bold; settings get secure font_weight_adjustment",
].join("; ");

export interface AndroidA11y {
  state: A11yState;
  supported: DeviceToolAction[];
}

export function parseAndroidA11y(s: Map<string, string>): AndroidA11y {
  const get = (key: string) => (s.get(key) ?? "").trim();
  const sdk = Number(get("sdk"));
  const hasTalkBack = get("talkback").includes("package:");
  const hasBold = Number.isFinite(sdk) && sdk >= BOLD_TEXT_SDK;
  const bold = Number(get("bold"));

  return {
    supported: [
      ...(hasTalkBack ? (["screen_reader"] as const) : []),
      ...(hasBold ? (["bold_text"] as const) : []),
      "layout_bounds",
    ],
    state: {
      ...NO_A11Y,
      screen_reader: hasTalkBack
        ? get("services").includes(`${TALKBACK_PACKAGE}/`)
        : null,
      bold_text: hasBold ? Number.isFinite(bold) && bold > 0 : null,
      layout_bounds: get("layout") === "true",
    },
  };
}

export interface A11yAdbCall {
  args: string[];
  optional?: boolean;
}

const secure = (key: string, value: string): A11yAdbCall => ({
  args: ["shell", "settings", "put", "secure", key, value],
});

/** Turns TalkBack on or off without dropping the other enabled services. */
function talkBackScript(on: boolean): string {
  const key = "enabled_accessibility_services";
  if (on) {
    return [
      `s=$(settings get secure ${key})`,
      `case "$s" in *${TALKBACK_PACKAGE}/*) ;; ""|null) settings put secure ${key} ${TALKBACK_SERVICE} ;; *) settings put secure ${key} "$s:${TALKBACK_SERVICE}" ;; esac`,
      "settings put secure accessibility_enabled 1",
    ].join("; ");
  }

  return [
    `s=$(settings get secure ${key} | tr ':' '\\n' | grep -v '^${TALKBACK_PACKAGE}/' | tr '\\n' ':' | sed 's/:*$//')`,
    `if [ -z "$s" ]; then settings delete secure ${key}; else settings put secure ${key} "$s"; fi`,
  ].join("; ");
}

/** adb calls for an accessibility action, or null when it isn't one. */
export function androidA11yCalls(r: DeviceToolRequest): A11yAdbCall[] | null {
  switch (r.action) {
    case "screen_reader":
      return [{ args: ["shell", talkBackScript(r.enabled!)] }];
    case "bold_text":
      return [secure("font_weight_adjustment", r.enabled ? BOLD_WEIGHT : "0")];
    case "layout_bounds":
      return [
        {
          args: [
            "shell",
            "setprop",
            "debug.layout",
            r.enabled ? "true" : "false",
          ],
        },
        {
          args: ["shell", "service", "call", "activity", SYSPROPS_TRANSACTION],
          optional: true,
        },
      ];
    default:
      return null;
  }
}
