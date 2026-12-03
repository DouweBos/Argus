// Android capture moved to @argus/device-stream; this path stays for embedders that import it.
export {
  androidButton,
  androidKeyboard,
  androidTouch,
  bootAndroidEmulator,
  checkAndroidTools,
  disconnectAndroidDevice,
  findAdb,
  forceStopAndroidCapture,
  isAndroidCapturing,
  listAndroidDevices,
  listAvds,
  startAndroidCapture,
  stopAndroidCapture,
  type AndroidDevice,
} from "@argus/device-stream";
