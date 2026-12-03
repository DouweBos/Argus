# @argus/tunnel

How a machine gets reached from outside its LAN, without the gateway itself.

- **cloudflared**: `findCloudflared`, `ensureCloudflared` (downloads the pinned
  release into `$ARGUS_HOME/bin/cloudflared`, checksum-verified),
  `canInstallCloudflared`, `CloudflaredInstallError`.
- **Managed tunnel** (a named tunnel the account service issues a token for):
  `startManagedTunnel(run, hooks)`, `stopManagedTunnel`,
  `getManagedTunnelState`/`getManagedTunnelUrl`, `killManagedTunnelNow`.
- **Quick tunnels and Tailscale funnel**: `startTunnel`, `stopTunnel`,
  `getTunnelState(s)`, `subscribeTunnelChange`, `markTunnelReachability`,
  `killTunnelsNow`.
- **Endpoints**: `getEndpoints()` ranks LAN, tailnet and tunnel URLs for a
  client; `LOCAL_GATEWAY_PORT` (`ARGUS_REMOTE_PORT`, default 47615),
  `isDirectLanPeer`, `setGatewayOnLan`/`onLanChange`.
- **Reachability**: `probeGatewayUrl`, `waitForPublicDns`, and the probe's
  server half, `HEALTH_PATH` + `healthBody()`, which whatever serves the
  gateway answers.

Depends only on `@argus/host-kit` (for `ARGUS_HOME`). Turning tunnels on from
settings, account sign-in and legacy-tunnel migration stay in `@argus/host`
(`services/remote/remoteService.ts`, `legacyTunnels.ts`,
`services/account/tunnel.ts`): they read app settings and send telemetry.

State is module-level (one process, one set of tunnels).

`pnpm build`, `pnpm test`, `pnpm typecheck`.
