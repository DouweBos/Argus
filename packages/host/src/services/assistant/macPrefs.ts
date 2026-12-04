/** The Mac app's own preferences, through the platform bridge. */

import type { SettingEntry } from "./catalog";
import { hostPlatform } from "@argus/host/platform";

const UNAVAILABLE =
  "Mac app preferences can only be changed while Argus for Mac is open.";

export function macPreferenceEntries(): SettingEntry[] {
  return hostPlatform()
    .macPreferences.list()
    .map((p) => ({
      scope: "mac",
      key: p.key,
      type: p.type,
      description: p.description,
    }));
}

export function readMacPreferences(): Record<string, unknown> {
  const list = hostPlatform().macPreferences.list();
  if (list.length === 0) {
    throw UNAVAILABLE;
  }

  return Object.fromEntries(list.map((p) => [p.key, p.value]));
}

/** Whether `value` fits a type as the Mac app spells it. */
export function fitsMacType(type: string, value: unknown): boolean {
  if (type === "boolean") {
    return typeof value === "boolean";
  }
  if (type === "string") {
    return typeof value === "string";
  }
  if (type.startsWith("one of ")) {
    return type
      .slice("one of ".length)
      .split(", ")
      .some((v) => v === JSON.stringify(value));
  }
  const range = /^(integer|number)(?: (-?[\d.]+)–(-?[\d.]+))?$/.exec(type);
  if (range) {
    const [, kind, min, max] = range;

    return (
      typeof value === "number" &&
      (kind === "number" || Number.isInteger(value)) &&
      (min === undefined || (value >= Number(min) && value <= Number(max)))
    );
  }

  return true;
}

export function validateMacPatch(patch: Record<string, unknown>): void {
  const list = hostPlatform().macPreferences.list();
  if (list.length === 0) {
    throw UNAVAILABLE;
  }
  for (const [key, value] of Object.entries(patch)) {
    const pref = list.find((p) => p.key === key);
    if (!pref) {
      throw `Unknown mac setting: ${key}. Only the keys in the settings catalog can be changed.`;
    }
    if (!fitsMacType(pref.type, value)) {
      throw `Invalid value for mac.${key}: ${JSON.stringify(value)} (${pref.type}).`;
    }
  }
}

export function writeMacPreferences(patch: Record<string, unknown>): void {
  hostPlatform().macPreferences.set(patch);
}
