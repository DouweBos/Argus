# @argus/device-stream

Video and input for iOS simulators and Android emulators/devices on this Mac.

Call `setDeviceAssetResolver(name => path)` once before capturing: it says
where `argus-sim-bridge`, `argus-sim-input`, `scrcpy-server.jar` and
`emulator_controller.proto` live (`@argus/host` points it at the app bundle or
the checkout's `native/` build output).

- **Android**: `listAndroidDevices`, `listAvds`, `bootAndroidEmulator`,
  `startAndroidCapture(serial)` / `stopAndroidCapture`, `androidTouch`,
  `androidKeyboard`, `androidButton`. Emulators stream over the emulator's
  gRPC endpoint, everything else over scrcpy. Live captures are in
  `androidCaptureSessions` (the host's `appState.androidDevices` is that map).
- **iOS building blocks**: `SimBridge` (the argus-sim-bridge process: H.264
  capture, touch, display info), `sendKeyUsage`/`sendButtonUsage`
  (argus-sim-input), `hidUsageForKeyCode`, `simctl` helpers and their failure
  classification (`simulatorProblem`), `startIosVideoStream`.
- **Where a device runs**: `DeviceMachine` and `localMachine`; anything that
  can exec, spawn and connect (the host's SSH device hosts) plugs in.
- **Video**: `H264AccessUnitParser`, `readAnnexB`, `AccessUnitWriter`, RTP
  (de)packetizing and `receiveWebRtcVideo`, adaptive bitrate targets
  (`remoteBitrate`), and the fan-out `onVideo(listener)` every encoded frame
  goes through. Frames are also emitted on the `@argus/host-kit` bus as
  `ios_video_*` / `android_video_*` events.
- **Types**: `DeviceSource`, `DeviceSession`, `VideoSink`, `DisplayInfo`, the
  contract a device source implements.

## What stays in `@argus/host`

The iOS session layer: the device hub and source registry (`deviceHub`,
`deviceSources`, `machineSource`, `machineSession`, `iosCapture`, `ios.ts`),
the simulator pool agents reserve devices from, fold/orientation state through
conductor, remote-viewer bitrate (`remoteVideo`) and simulator repair. They
read `appState`, send telemetry, call conductor and the SSH device-host
registry. They compose this package's pieces; extracting them next means
injecting telemetry and the device-host registry into `machineSource`.

`pnpm build`, `pnpm test`, `pnpm typecheck`.
