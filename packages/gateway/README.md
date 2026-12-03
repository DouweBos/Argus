# @argus/gateway

The transport half of the remote gateway: what a phone, browser or Playable's
web app talks to, minus what Argus answers.

- **Noise**: `NoiseHandshake` (IK, with a `psk1` variant for pairing),
  `NoiseSession` (`encrypt`/`decrypt`), `generateKeypair`. Pairing key
  derivation: `derivePairingPsk`, `deriveSas`.
- **Framing**: `TAG_JSON`, `TAG_MEDIA` and the media messages
  `buildConfigBody` / `buildFrameBody` / `buildJpegBody`, `allocStreamId`,
  `BACKPRESSURE_LIMIT`. The client half is `H264CanvasDecoder` and the
  transport in `@argus/remote-client`.
- **Method table**: `registerRemoteExtension("playable.create_project",
{ tier, handler })` adds a dotted method any paired client can call;
  `remoteExtension(method)` looks one up. Built-in methods cannot be
  shadowed and scoped (guest) grants never reach extensions.
- **Port tunnels**: `PortTunnelHub` carries TCP over the gateway socket
  (`TAG_TUNNEL`); `allowTunnelPort(port)` opens a port to any control
  device, beyond the session ports Argus allows on its own.
- **Per connection**: `runInConnection` / `onConnectionClose` scope work to a
  client and undo it when the client drops; `claimDevice` / `releaseDevice`
  arbitrate which remote client drives a device (soft, expires when idle).

## What stays in `@argus/host`, and why

`DeviceConnection` (`services/remote/gateway.ts`), the WebSocket server
(`localGatewayServer.ts`, including `allowHostedWebOrigin`), pairing
(`pairing.ts`), the device store and the built-in method handlers
(`capabilities.ts`). `DeviceConnection.handleBroadcast` translates ~40 host
event channels (agents, sessions, drafts, huddles, transfers) into the wire
protocol and reads `appState` throughout; the server checks account trust; the
device store shares secret storage with the account service; and
`capabilities.ts` dispatches into ~40 host services. The seam to cut next is
`DeviceConnection`: give it a broadcast translator and a method dispatcher as
constructor arguments, with Argus's as the default, and move it here with the
server. Until then an embedder adds methods through `registerRemoteExtension`
and runs the whole gateway through `startHost()`.

`pnpm build`, `pnpm test`, `pnpm typecheck`.
