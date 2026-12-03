# @argus/account

This computer's identity, and its place in an Argus account.

- **Device store** (`deviceStore`): the host's static X25519 key
  (`getDesktopIdentity`), QR-paired devices (`findDeviceByStaticKey`,
  `saveDevice`, `revokeDevice`, …) and the account record, sealed in
  `$ARGUS_HOME/remote-devices.json`. `configureDeviceStore({ storage })`
  picks the cipher; unset it is `nodeSecretStorage()`, the scheme every host
  on a home shares.
- **Trust** (`trust`, `lifecycle`): the signed member log, verified and
  cached. `accountAllowsDevice(device)` and `findAccountDeviceFresh(key)` are
  what a gateway asks when a key handshakes; `applyPushedEntries` takes a
  client's `account.sync`.
- **Link** (`link`, `service`): `startLink(surface)` runs the device-code
  claim, `startAccount({ disconnect })` / `stopAccount()` run presence and the
  log poll, `getAccountStatus`, `remoteAccountStatus`, `logout`.
  `setLinkBrowserOpener(fn)` opens the claim page for an in-app link.
- **Managed tunnel** (`tunnel`): the account's named cloudflared tunnel,
  started and stopped with the link (`syncAccountTunnel`).
- **Console**: `attachConsoleAccount(print)` answers `login`, `approve`,
  `account` and `logout` typed into the terminal a host runs in.
- **Fixtures**: `fixtureBuilder` and `fakeAccountService` for tests.

Telemetry goes through `@argus/host-kit`'s `capture`, state changes onto its
bus (`account:status`, `account:link-state`).

## What stays in `@argus/host`

Relay push to account devices (`services/account/push.ts`), which rides the
host's push dispatch, and the host commands and gateway methods that expose
all of this.

`pnpm build`, `pnpm test`, `pnpm typecheck`.
