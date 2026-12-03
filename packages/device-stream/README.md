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
  `new MachineSession(machine, deviceId, udid)` is one simulator's capture on
  it: `start()`, its `video` (hand it to `startIosVideoStream`), a
  bitrate-capped `adaptiveVideo`, `input` (touch, buttons, keys) and
  `displayInfo()`.
- **Device state**: `getSimulatorDeviceState(udid, display, inputBlocked)`
  (orientation and hinge through conductor; `setConductorPathResolver` says
  where it is, `conductor` on PATH by default), `setSimulatorOrientation`,
  `setSimulatorFold`, and `publishSimulatorDeviceState`, which emits
  `simulator_device_state` on the bus when anything moved.
  `deviceHubInputBlocked(udid)` says when Xcode's DeviceHub holds a
  simulator's input: it started after the simulator booted, and only a
  restart without it releases that. `rebootSimulatorOn(machine, udid)` (and
  `bootSimulatorOn` / `shutdownSimulatorOn`) does the restart.
- **Remote viewers**: `watchRemoteVideo(deviceId, platform, viewer)` shares one
  adaptive encode between every viewer over the network and retargets it for
  the most congested; `setAdaptiveVideoSource(fn)` says where a device's
  adaptive encode comes from (else viewers ride the shared stream).
- **Video**: `H264AccessUnitParser`, `readAnnexB`, `AccessUnitWriter`, RTP
  (de)packetizing and `receiveWebRtcVideo`, adaptive bitrate targets
  (`remoteBitrate`), and the fan-out `onVideo(listener)` every encoded frame
  goes through. Frames are also emitted on the `@argus/host-kit` bus as
  `ios_video_*` / `android_video_*` events.
- **Types**: `DeviceSource`, `DeviceSession`, `VideoSink`, `DisplayInfo`, the
  contract a device source implements.

## What stays in `@argus/host`

The iOS session layer: the source registry (`deviceSources`,
`machineSource`, `iosCapture`, `ios.ts`), the simulator pool agents reserve
devices from, the bundled conductor's path, DeviceHub telemetry and simulator
repair. They read `appState` and the SSH device-host registry, and compose
this package's pieces. An embedder that
only streams local simulators drives a `MachineSession` on `localMachine`
directly, as Playable's runner does.

`pnpm build`, `pnpm test`, `pnpm typecheck`.
