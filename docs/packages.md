# Packages

The host core is split into packages an embedder can depend on one at a time,
instead of taking all of `@argus/host`. They are private workspace packages
(not published to npm), each with its own `build`, `test` and `typecheck`
scripts and a README listing its API.

## The packages

| Package                  | What it is                                                                                                                                | Depends on                                 |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `@argus/host-kit`        | The logger and its error sink, the host event bus, `ARGUS_HOME`                                                                           | nothing                                    |
| `@argus/tunnel`          | cloudflared download and supervision, quick and managed tunnels, Tailscale funnel, endpoints, reachability probes                         | host-kit                                   |
| `@argus/agent-runner`    | The `LlmRunner` contract, the Claude Code runner and one-shot helper, the agent daemon                                                    | host-kit                                   |
| `@argus/device-stream`   | iOS simulator bridge and input clients, Android capture (scrcpy, emulator gRPC) and input, H.264/RTP/WebRTC video                         | host-kit                                   |
| `@argus/gateway`         | Noise channel, the client channel and WebSocket server, frame and media encoding, the extension method table, port tunnels, device claims | host-kit, remote-protocol, tunnel          |
| `@argus/conversation`    | The stream-json reducer, live conversations and their deltas, the transcript wire translation                                             | host-kit, remote-protocol                  |
| `@argus/account`         | The host key and paired-device store, the account link, member-log trust, presence and the managed tunnel                                 | gateway, host-kit, remote-protocol, tunnel |
| `@argus/remote-protocol` | The command catalog, wire models and capabilities                                                                                         | —                                          |
| `@argus/remote-client`   | The client half of the gateway: handshake, pairing, transport, `H264CanvasDecoder`                                                        | —                                          |
| `@argus/client-core`     | Client logic shared by the web client and others: routes, load phases, errors                                                             | remote-protocol                            |
| `@argus/peacock`         | The design system                                                                                                                         | client-core, remote-protocol               |
| `@argus/host`            | Everything else, composed: sessions, agents, the gateway server, commands, `startHost()`                                                  | all of the above                           |

None of the extracted packages imports `@argus/host`, and none reads
`appState`. Where they used to, the host now passes the value in:

- `new ClaudeCodeRunner({ settings })` reads `{ artifacts, partialMessages }`
  on every spawn; the host's runner registry feeds it app settings.
- `setDeviceAssetResolver(fn)` tells device capture where the native helpers
  are; `startHost()` points it at the app bundle or the checkout.
- `androidCaptureSessions` is the Android capture registry;
  `appState.androidDevices` is the same map.
- `new PortTunnelHub(sink, { sessionExists })` asks the host whether a
  tunnel's session still exists.

## Building

In the workspace every package resolves to its TypeScript source (`exports`
points at `src/`), so Vite, esbuild and Vitest consumers — the web client,
the bundled host, Playable — compile it directly and need no build step.

`pnpm build:packages` (part of `pnpm build`) builds each package to `dist/`:
an ESM bundle per entry point and `.d.ts` files. `publishConfig` swaps
`exports` to `dist/` when a package is packed, so a tarball (`pnpm pack`)
works for a consumer outside the workspace. Peacock's styles land in
`dist/index.css` next to the copied `tokens.css`, `fonts.css` and `reset.css`.

Subpaths (`@argus/tunnel/endpoints`) exist in the workspace so tests can mock
one module; only the index (and `@argus/agent-runner/daemon`) is public.

## Composing an embedder

The simplest embedder still runs the whole host and adds to it, as
Playable's runner does (it starts the host through `@argus/host/bin/argus-host`):

```ts
import { startHost } from "@argus/host/boot";
import { allowTunnelPort, registerRemoteExtension } from "@argus/gateway";

startHost({ forceRemote: true });
registerRemoteExtension("playable.create_project", {
  tier: "control",
  handler: async (params, ctx) => createProject(params, ctx.deviceId),
});
allowTunnelPort(8081); // Metro, reachable through the gateway's port tunnels
```

An embedder that wants less than the host builds on the packages directly:

```ts
import { ClaudeCodeRunner } from "@argus/agent-runner";
import {
  listAndroidDevices,
  onVideo,
  setDeviceAssetResolver,
  startAndroidCapture,
} from "@argus/device-stream";
import { setErrorSink } from "@argus/host-kit";

setErrorSink((scope, args) => report(scope, args));
setDeviceAssetResolver((name) => path.join(resourcesDir, name));

const runner = new ClaudeCodeRunner();
const agent = await runner.spawn({ agentId, cwd, prompt /* … */ });

const [device] = await listAndroidDevices();
await startAndroidCapture(device.serial);
onVideo(device.serial, (event) => forwardToClient(event));
```

What it cannot get without `@argus/host` yet is the gateway server itself
(`DeviceConnection`, the WebSocket server, pairing and the device store) and
Argus's agent service (conversations, chat history, scratch pads). Each
package README says where that seam is.

The old deep paths an embedder may already import keep working:
`@argus/host/logger`, `@argus/host/bus`, `@argus/host/lib/argusHome`,
`@argus/host/services/simulator/android`,
`@argus/host/services/remote/remoteExtensions` and
`@argus/host/services/tunnel/allowedPorts` re-export from the packages.
