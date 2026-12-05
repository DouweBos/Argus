/** Device Tools' labels, presets and notices, as `DeviceToolLabels` words them on the Mac and phone. */

import type { GatewayParams, GatewayResult } from "@argus/remote-protocol";

/** The gateway's Device Tools shapes, by name. */
export type DeviceToolRequest = GatewayParams<"devices.tool">["tool"];
export type DeviceToolState = GatewayResult<"devices.tool_state">["state"];
export type DeviceToolAction = DeviceToolState["supported"][number];
export type DevicePermission = DeviceToolState["permissions"][number];
export type DeviceTextSize = NonNullable<DeviceToolState["text_size"]>;
export type DeviceAppearance = NonNullable<DeviceToolState["appearance"]>;
export type DeviceColorFilter = NonNullable<DeviceToolState["color_filter"]>;
export type DevicePermissionChange = NonNullable<DeviceToolRequest["change"]>;
export type DeviceToolPlatform = "android" | "ios";

export interface DeviceLocationPreset {
  name: string;
  latitude: number;
  longitude: number;
}

export const DEVICE_LOCATION_PRESETS: DeviceLocationPreset[] = [
  { name: "San Francisco", latitude: 37.7749, longitude: -122.4194 },
  { name: "New York", latitude: 40.7128, longitude: -74.006 },
  { name: "London", latitude: 51.5074, longitude: -0.1278 },
  { name: "Amsterdam", latitude: 52.3676, longitude: 4.9041 },
  { name: "Tokyo", latitude: 35.6762, longitude: 139.6503 },
];

/** "lat, lng" (comma or space separated), in range, or null. */
export function parseDeviceLocation(
  text: string,
): { latitude: number; longitude: number } | null {
  const parts = text
    .split(/[,\s]+/)
    .filter((p) => p !== "")
    .map(Number);
  if (parts.length !== 2 || parts.some((n) => !Number.isFinite(n))) {
    return null;
  }
  const [latitude, longitude] = parts as [number, number];
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
    return null;
  }

  return { latitude, longitude };
}

/** One line after an action whose effect the panel can't show. */
export function deviceToolNotice(request: DeviceToolRequest): string | null {
  switch (request.action) {
    case "location":
      return "Location set";
    case "clear_location":
      return "Location cleared";
    case "permission":
      if (request.change === "grant") {
        return "Permission granted";
      }

      return request.change === "revoke"
        ? "Permission revoked"
        : "Permission reset";
    case "terminate_app":
      return "App terminated";
    case "relaunch_app":
      return "App relaunched";
    case "push":
      return "Notification sent";
    case "open_url":
      return "URL opened";
    default:
      return null;
  }
}

export const DEVICE_COLOR_FILTERS: DeviceColorFilter[] = [
  "none",
  "grayscale",
  "red_green",
  "green_red",
  "blue_yellow",
];

/** The names iOS Settings uses. */
export const DEVICE_COLOR_FILTER_LABELS: Record<DeviceColorFilter, string> = {
  none: "Off",
  grayscale: "Grayscale",
  red_green: "Red/Green (Protanopia)",
  green_red: "Green/Red (Deuteranopia)",
  blue_yellow: "Blue/Yellow (Tritanopia)",
};

export const DEVICE_TEXT_SIZES: DeviceTextSize[] = [
  "small",
  "default",
  "large",
  "extra_large",
];

export const DEVICE_TEXT_SIZE_LABELS: Record<DeviceTextSize, string> = {
  small: "Small",
  default: "Default",
  large: "Large",
  extra_large: "Extra Large",
};

export const DEVICE_PERMISSION_LABELS: Record<DevicePermission, string> = {
  camera: "Camera",
  microphone: "Microphone",
  photos: "Photos",
  contacts: "Contacts",
  calendar: "Calendar",
  location: "Location",
  notifications: "Notifications",
};

export function deviceScreenReaderLabel(platform: DeviceToolPlatform): string {
  return platform === "ios" ? "VoiceOver" : "TalkBack";
}

export function deviceReduceMotionDetail(
  platform: DeviceToolPlatform,
): string | null {
  return platform === "android" ? "Turns every animation scale off." : null;
}

/** Lock/power and volume, which have no place on the toolbar. */
export function deviceHardwareButtons(
  platform: DeviceToolPlatform,
): { id: string; label: string }[] {
  return platform === "ios"
    ? [
        { id: "ios_power", label: "Lock" },
        { id: "ios_volume_up", label: "Volume Up" },
        { id: "ios_volume_down", label: "Volume Down" },
      ]
    : [
        { id: "power", label: "Power" },
        { id: "volume_up", label: "Volume Up" },
        { id: "volume_down", label: "Volume Down" },
      ];
}
