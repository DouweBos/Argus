import type { HostFeatures } from "@argus/remote-protocol";

/** What this host can do on `platform`; everything platform-bound is Mac-only today. */
export function hostFeatures(
  platform: NodeJS.Platform = process.platform,
): HostFeatures {
  const mac = platform === "darwin";

  return {
    platform,
    ios_simulators: mac,
    xcode: mac,
    keep_awake: mac,
    mac_app_mirroring: mac,
    handoff: mac,
    mac_preferences: mac,
  };
}
