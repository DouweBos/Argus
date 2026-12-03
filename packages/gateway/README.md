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
- **Client channel**: `GatewayConnection` decrypts frames, parses envelopes,
  tracks subscriptions, answers requests through its abstract `route`, carries
  port tunnels (`tunnelAllowed`) and sends events (`pushEvent`, validated
  against the protocol's schemas) and media (`emitMedia`). `GatewayError` /
  `unknownMethodError` are what a handler throws. `PASS_THROUGH`,
  `frameReader` and `encodeFrame` run the same channel over a Unix socket.
- **Server**: `startLocalGateway(port, identity, opts)` serves `/device`
  (Noise IK, then a connection), `/pair`, the health probe and a static web
  client. `configureGatewayServer(hooks)` says who may connect and what each socket gets;
  `allowHostedWebOrigin(origin)` admits a web app on another origin.

## What stays in `@argus/host`, and why

`DeviceConnection` (`services/remote/gateway.ts`), Argus's `GatewayConnection`:
it translates ~40 host event channels (agents, sessions, drafts, huddles,
transfers) into the wire protocol and reads `appState` throughout. The
server's hooks (`localGatewayServer.ts`: account trust, huddle guests,
telemetry), QR pairing (`pairing.ts`) and the built-in method handlers
(`capabilities.ts`, which dispatch into ~40 host services) stay with it. An
embedder that wants less writes its own `GatewayConnection` and methods, as
Playable's runner does.

`pnpm build`, `pnpm test`, `pnpm typecheck`.
