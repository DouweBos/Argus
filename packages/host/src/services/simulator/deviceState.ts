/**
 * Fold, orientation and input state for iOS simulators, from
 * `@argus/device-stream`, driven through the conductor Argus bundles.
 */

import { setConductorPathResolver } from "@argus/device-stream";
import { getConductorBinPath } from "../cli/conductor";

setConductorPathResolver(getConductorBinPath);

export {
  type DeviceOrientation,
  type DisplayInfo,
  type FoldPose,
  type FoldState,
  type SimulatorDeviceState,
  forgetSimulatorDeviceState,
  getSimulatorDeviceState,
  isLandscape,
  publishSimulatorDeviceState,
  rotationForUiOrientation,
  setSimulatorFold,
  setSimulatorOrientation,
} from "@argus/device-stream";
