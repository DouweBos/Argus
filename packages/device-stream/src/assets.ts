/**
 * The native helpers device capture runs. Where they live depends on how the
 * embedder ships (an app bundle's resources, a checkout's build output), so
 * the embedder says, once, before the first capture.
 */

export type DeviceAsset =
  | "argus-sim-bridge"
  | "argus-sim-input"
  | "emulator_controller.proto"
  | "scrcpy-server.jar";

let resolver: ((asset: DeviceAsset) => string) | null = null;

export function setDeviceAssetResolver(
  fn: ((asset: DeviceAsset) => string) | null,
): void {
  resolver = fn;
}

/** Absolute path of a bundled helper. Throws until a resolver is set. */
export function deviceAssetPath(asset: DeviceAsset): string {
  if (!resolver) {
    throw new Error(
      `No device asset resolver: call setDeviceAssetResolver() before capturing (wanted ${asset})`,
    );
  }

  return resolver(asset);
}
