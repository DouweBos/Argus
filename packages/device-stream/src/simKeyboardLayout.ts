/**
 * The hardware keyboard layout an iOS simulator reads key presses through, and
 * matching it to the Mac's, as Simulator.app's "Use the Same Keyboard Language
 * as macOS" does. iOS keeps it as the `hw=` field of each `AppleKeyboards`
 * entry; the names it accepts are the keys of the runtime's
 * `USBKeyboardLayouts.plist`.
 */

import type { DeviceMachine } from "./machine";

const LAYOUTS_PLIST =
  "/System/Library/KeyboardLayouts/USBKeyboardLayouts.bundle/USBKeyboardLayouts.plist";
const MAC_LAYOUT_PREFIX = "com.apple.keylayout.";
const TIMEOUT_MS = 30_000;

/** iOS's own pick, from the software keyboard's language. */
export const AUTOMATIC_LAYOUT = "Automatic";

/** Layouts whose unmodified and shifted keys type what a US keyboard does. */
const US_COMPATIBLE = new Set(["US", "ABC", "US Extended", AUTOMATIC_LAYOUT]);

/** Keys typed by HID usage land as the US layout would type them. */
export function isUsHardwareLayout(hw: string | null): boolean {
  return hw === null || US_COMPATIBLE.has(hw);
}

function normalize(name: string): string {
  return name.toLowerCase().replace(/[\s.]/g, "");
}

/**
 * The runtime's layout name for a macOS input source id such as
 * `com.apple.keylayout.German`, matched by name with spaces and dots dropped;
 * null when the runtime has no such layout.
 */
export function hardwareLayoutFor(
  macLayoutId: string,
  layouts: Record<string, { KeyLayoutName?: string }>,
): string | null {
  if (!macLayoutId.startsWith(MAC_LAYOUT_PREFIX)) {
    return null;
  }
  const wanted = normalize(macLayoutId.slice(MAC_LAYOUT_PREFIX.length));
  const loose = (name: string) => normalize(name).replace(/[-_]/g, "");
  for (const strict of [true, false]) {
    const match = Object.entries(layouts).find(([key, layout]) =>
      [key, layout.KeyLayoutName ?? key].some((name) =>
        strict
          ? normalize(name) === wanted
          : loose(name) === wanted.replace(/[-_]/g, ""),
      ),
    );
    if (match) {
      return match[0];
    }
  }

  return null;
}

/** Parse `defaults read`'s old-style plist array of strings. */
export function parseDefaultsArray(output: string): string[] {
  const inner = output.trim().replace(/^\(/, "").replace(/\)$/, "");
  const items: string[] = [];
  const pattern = /"((?:[^"\\]|\\.)*)"|([^\s,]+)/g;
  for (const match of inner.matchAll(pattern)) {
    items.push(
      match[1] !== undefined ? match[1].replace(/\\(.)/g, "$1") : match[2],
    );
  }

  return items;
}

/** The `hw=` of the first entry that has one. */
export function hardwareLayoutOf(keyboards: string[]): string | null {
  for (const entry of keyboards) {
    const hw = /(?:^|[@;])hw=([^;]*)/.exec(entry)?.[1];
    if (hw) {
      return hw;
    }
  }

  return null;
}

/**
 * Point every keyboard at `hw`. A fresh device has no list yet; it gets the
 * locale's QWERTY keyboard and emoji, which is what iOS shows without one.
 */
export function withHardwareLayout(
  keyboards: string[],
  hw: string,
  locale: string,
): string[] {
  const list =
    keyboards.length > 0
      ? keyboards
      : [`${locale}@sw=QWERTY`, "emoji@sw=Emoji"];

  return list.map((entry) => {
    if (/(?:^|[@;])hw=/.test(entry)) {
      return entry.replace(/((?:^|[@;])hw=)[^;]*/, `$1${hw}`);
    }

    return entry.includes("@") ? `${entry};hw=${hw}` : `${entry}@hw=${hw}`;
  });
}

async function readGlobal(
  machine: DeviceMachine,
  udid: string,
  key: string,
): Promise<string | null> {
  try {
    const { stdout } = await machine.exec(
      "xcrun",
      ["simctl", "spawn", udid, "defaults", "read", "-g", key],
      { timeoutMs: TIMEOUT_MS },
    );

    return stdout;
  } catch {
    // Unset on a fresh device.
    return null;
  }
}

/** The device's keyboards as `AppleKeyboards` lists them. */
export async function readSimKeyboards(
  machine: DeviceMachine,
  udid: string,
): Promise<string[]> {
  const out = await readGlobal(machine, udid, "AppleKeyboards");

  return out ? parseDefaultsArray(out) : [];
}

/** The hardware layouts this device's runtime knows, by name. */
export async function readRuntimeLayouts(
  machine: DeviceMachine,
  udid: string,
): Promise<Record<string, { KeyLayoutName?: string }>> {
  const { stdout: root } = await machine.exec(
    "xcrun",
    ["simctl", "getenv", udid, "SIMULATOR_ROOT"],
    { timeoutMs: TIMEOUT_MS },
  );
  const { stdout } = await machine.exec(
    "plutil",
    ["-convert", "json", "-o", "-", `${root.trim()}${LAYOUTS_PLIST}`],
    { timeoutMs: TIMEOUT_MS },
  );

  return JSON.parse(stdout) as Record<string, { KeyLayoutName?: string }>;
}

export type SimLayoutOutcome =
  | { kind: "applied"; hw: string }
  | { kind: "unchanged"; hw: string }
  | { kind: "unknown_layout"; hw: string | null };

/**
 * Set the device's hardware layout to the one matching `macLayoutId` and tell
 * iOS to reload it. Leaves the device alone when its runtime has no match.
 */
export async function applySimKeyboardLayout(
  machine: DeviceMachine,
  udid: string,
  macLayoutId: string,
): Promise<SimLayoutOutcome> {
  const [layouts, keyboards] = await Promise.all([
    readRuntimeLayouts(machine, udid),
    readSimKeyboards(machine, udid),
  ]);
  const current = hardwareLayoutOf(keyboards);
  const hw = hardwareLayoutFor(macLayoutId, layouts);
  if (!hw) {
    return { kind: "unknown_layout", hw: current };
  }
  if (keyboards.length > 0 && keyboards.every((k) => k.includes(`hw=${hw}`))) {
    return { kind: "unchanged", hw };
  }
  const locale =
    (await readGlobal(machine, udid, "AppleLocale"))?.trim().split("@")[0] ||
    "en_US";
  const next = withHardwareLayout(keyboards, hw, locale);
  await machine.exec(
    "xcrun",
    [
      "simctl",
      "spawn",
      udid,
      "defaults",
      "write",
      "-g",
      "AppleKeyboards",
      "-array",
      ...next,
    ],
    { timeoutMs: TIMEOUT_MS },
  );
  // Running apps pick the change up from the notification; new ones read the
  // preference anyway, so a missed notification isn't a failure.
  await machine
    .exec(
      "xcrun",
      [
        "simctl",
        "spawn",
        udid,
        "notifyutil",
        "-p",
        "AppleKeyboardsPreferencesChangedNotification",
      ],
      { timeoutMs: TIMEOUT_MS },
    )
    .catch(() => {});

  return { kind: "applied", hw };
}
