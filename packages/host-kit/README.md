# @argus/host-kit

The leaf services every plain-Node Argus package shares. Nothing here imports
another Argus package, so anything can depend on it without a cycle.

- `createLogger(scope)`, `log`/`info`/`warn`/`error`/`debug`, `setErrorSink(fn)`:
  the scoped console logger. The host points the error sink at telemetry; an
  embedder can point it anywhere.
- `addHostEventSink(fn)`, `emitHostEvent(channel, ...args)`: the event bus
  services push into and transports (the gateway, the UI socket) drain.
- `argusHomeDir()`, `isServerMode()`: where state lives (`ARGUS_HOME`, else
  `~/.argus`, or `~/.argus-server` with `ARGUS_SERVER=1`); `canonicalPath(p)`.
- `nodeSecretStorage()`: the AES-GCM `SecretStorage` every host on a home
  shares, its key in the login keychain (or a 0600 file for a temp home).
- `capture(event, props)`, `setTelemetrySink(fn)`: usage events from the
  packages. The host routes them into its typed catalog; unset, they drop.

They live in one package rather than being injected per package so every
extracted package logs, emits and resolves paths through the same instance.
`@argus/host` re-exports them from its old paths (`@argus/host/logger`,
`@argus/host/bus`, `@argus/host/lib/argusHome`).

`pnpm build` writes `dist/`, `pnpm test`, `pnpm typecheck`.
