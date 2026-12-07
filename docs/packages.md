# Packages

The host core is split into packages an embedder can depend on one at a time,
instead of taking all of `@argus/host`. They are private workspace packages
(not published to npm), each with its own `build`, `test` and `typecheck`
scripts and a README listing its API.

## The packages

| Package                  | What it is                                                                                                                                                                                                      | Depends on                                 |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `@argus/host-kit`        | The logger and its error sink, the host event bus, `ARGUS_HOME`                                                                                                                                                 | nothing                                    |
| `@argus/tunnel`          | cloudflared download and supervision, quick and managed tunnels, Tailscale funnel, endpoints, reachability probes                                                                                               | host-kit                                   |
| `@argus/agent-runner`    | The `LlmRunner` contract, the Claude Code runner and one-shot helper, the agent daemon                                                                                                                          | host-kit                                   |
| `@argus/device-stream`   | iOS simulator bridge and input clients, orientation/fold/DeviceHub state and restart, Android capture (scrcpy, emulator gRPC) and input, H.264/RTP/WebRTC video                                                 | host-kit                                   |
| `@argus/gateway`         | Noise channel, the client channel and WebSocket server, frame and media encoding, the extension method table, port tunnels, device claims                                                                       | host-kit, remote-protocol, tunnel          |
| `@argus/conversation`    | The stream-json reducer, live conversations and their deltas, the transcript wire translation                                                                                                                   | host-kit, remote-protocol                  |
| `@argus/account`         | The host key and paired-device store, the account link, member-log trust, presence and the managed tunnel                                                                                                       | gateway, host-kit, remote-protocol, tunnel |
| `@argus/claude-accounts` | Claude Code accounts (a credential namespace each), sign-in, plan limits for Claude and the other runners, usage warnings, and the agent policies at a limit: pin, switch, auto-continue, hand off, auto-switch | agent-runner, host-kit, remote-protocol    |
| `@argus/remote-protocol` | The command catalog, wire models and capabilities                                                                                                                                                               | —                                          |
| `@argus/remote-client`   | The client half of the gateway: handshake, pairing, transport, `H264CanvasDecoder`                                                                                                                              | —                                          |
| `@argus/client-core`     | Client logic shared by the web client and others: routes, load phases, errors                                                                                                                                   | remote-protocol                            |
| `@argus/peacock`         | The design system                                                                                                                                                                                               | client-core, remote-protocol               |
| `@argus/host`            | Everything else, composed: sessions, agents, the method handlers, commands, `startHost()`                                                                                                                       | all of the above                           |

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
- `configureClaudeAccounts({ agents, runners, … })` hands the account policies the host's agents (an
  adapter over `appState`), runner names, the warning setting and its
  notification path.

The desktop app's own reusable half (host supervisor, platform bridge,
updater, window and tray helpers, browser and device panels) is the Kotlin
`:desktop-kit` module; see [Desktop kit](desktop-kit.md).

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

The simplest embedder runs the whole host and adds to it:

```ts
import { startHost } from "@argus/host/boot";
import { allowTunnelPort, registerRemoteExtension } from "@argus/gateway";

startHost({ forceRemote: true });
registerRemoteExtension("myapp.create_project", {
  tier: "control",
  handler: async (params, ctx) => createProject(params, ctx.deviceId),
});
allowTunnelPort(8081); // a dev server, reachable through the gateway's port tunnels
```

An embedder that wants less builds its own host from the packages, as
Playable's runner does (`apps/runner/src/host/` in Playable):

- **Gateway**: a `GatewayConnection` subclass whose `route` answers the methods
  its clients call and whose `handleBroadcast` turns bus events into wire
  events; `configureGatewayServer` with `resolveGatewayDevice` from
  `@argus/account` (account-trusted devices only, no guests), then
  `startLocalGateway(port, await getDesktopIdentity(), …)`. The same
  connection runs over a Unix socket with `PASS_THROUGH`, `frameReader` and
  `encodeFrame`.
- **Account**: `startAccount({ disconnect })` for presence, the member log and
  the managed tunnel; `setMemberApp({ id, label })` before linking so the
  account shows which app this host is (Argus when unset);
  `attachConsoleAccount(print)` for `login` in a terminal;
  `remoteAccountStatus` and `applyPushedEntries` for `account.status` and
  `account.sync`.
- **Agents**: `new ClaudeCodeRunner().spawn(…)`, each stream line through
  `reduceEvent` into `seedLive`/`setLive` (which emit the deltas
  `toRemoteTranscriptDelta` puts on the wire), `transcriptPage` for
  `agents.transcript`, and `configureChatHistory` + `saveConversation` /
  `loadConversationByRunnerSession` + `fromSavedMessages` to resume.
- **Notes in a chat**: a line the embedder posts itself ("Continuing at
  14:00", "Switched to the Work account") goes in with
  `withNote(conversation, text, kind)` from `@argus/conversation`: a
  `role: "system"` message with `note: { kind }` (`limit`, `account` or
  `info`, which picks the icon). Every Argus chat view (ArgusUI, the Mac's
  transcript, `:ui` on Android and the desktop, the web client) draws it as a
  muted divider, never as the agent's reply. On the wire it is a
  `RemoteMessage` with `note`; its text is `text_blocks[0]`. The limit notes
  `@argus/claude-accounts` raises arrive as `agent:note:<agentId>`
  (`{ text, kind }`); pass them to `withNote` rather than writing your own.
- **Claude accounts**: `configureClaudeAccounts({ dataDir, agents, … })`
  once, `applyActiveAccountToProcessEnv()` and `ensureDefaultAccountSeeded()`
  at boot, `envForAccount(resolveAccountForSession(pin))` as the env of every
  `claude` it spawns, and each stream line through `classifyStreamLine` /
  `recordAuthOutcome`, `noteUsageRateLimitLine`, `noteRateLimitLine` and
  `noteLimitHit`, with `onTurnResult` on every `result`. `startUsageWarnings`
  and `startLimitAutoSwitch` turn on the background policies. The README of
  `@argus/claude-accounts` lists exactly what `AccountAgentHost` must answer.
- **Devices**: `setDeviceAssetResolver`, a `MachineSession` on `localMachine`
  per simulator handed to `startIosVideoStream`, `startAndroidCapture` for
  emulators, and `watchRemoteVideo` to forward frames with `emitMedia`.

The old deep paths an embedder may already import keep working:
`@argus/host/logger`, `@argus/host/bus`, `@argus/host/lib/argusHome`,
`@argus/host/services/simulator/android`,
`@argus/host/services/remote/remoteExtensions` and
`@argus/host/services/tunnel/allowedPorts` re-export from the packages.
