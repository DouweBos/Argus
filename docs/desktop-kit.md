# Desktop kit

`:desktop-kit` (`clients/android/desktop-kit`) holds the parts of
[Argus for Windows and Linux](desktop-app.md) that any Compose desktop app
around a bundled Node host needs: supervising the host, the platform bridge,
the updater, window and tray helpers, and the session browser and device
panels. Argus's `:desktop` is built on it, and an embedder builds its own
desktop app on it the same way, through the Argus checkout (a git submodule)
rather than a copy.

It is a Kotlin/JVM library on `:screens` (and so `:kit`, `:core` and `:ui`),
package `dev.houwert.argus.desktopkit`. Nothing in it names Argus: product
names, home and resource variables, feed URLs, preference nodes and telemetry
are passed in by the app.

## Using it

```kotlin
// settings.gradle.kts
include(":kit", ":core", ":ui", ":screens", ":desktop-kit")
listOf("kit", "core", "ui", "screens", "desktop-kit").forEach {
  project(":$it").projectDir = file("vendor/argus/clients/android/$it")
}

// desktop/build.gradle.kts
dependencies {
  implementation(project(":desktop-kit"))
  implementation(compose.desktop.currentOs)
}
```

## The host

`HostSupervisor` starts the bundled host, waits for its UI socket, restarts it
with backoff (five crashes in two minutes fail it), writes its output to
`<home>/logs/host.log`, and stops it on quit. When another app already holds
the home (`<home>/host.lock`) it attaches to that app's socket as a second
window, or reports it as `Locked` until `takeOver()`.

```kotlin
val profile = HostProfile(
  displayName = "Proteus runner",            // "Couldn't start the Proteus runner: …"
  homeVariable = "PROTEUS_HOME",
  resourcesVariable = "ARGUS_RESOURCES",
  nodeArguments = listOf("--max-old-space-size=8192"),
  hostArguments = listOf("--desktop"),
  lockOwners = setOf("desktop"),             // host.lock owners this app writes
  readyLine = "UI socket: ",                 // the default
)
val bundled = AppDirs.bundledHost("proteus-runner.js") // <app resources>/host/…, null in a checkout
val supervisor = HostSupervisor(
  HostSupervisor.Configuration(
    node = bundled?.node?.path ?: "node",
    hostScript = bundled?.script ?: File(checkout, "dist/proteus-runner.js"),
    resources = bundled?.resources,
    home = home,
    profile = profile,
    environment = mapOf("JAVA_HOME" to jdk.path),
  ),
  scope, // single-threaded: the UI thread
)
supervisor.onEvent = { event -> /* telemetry: Started, Crashed, GaveUp, LockConflict… */ }
supervisor.start()
```

The host is started as
`node <nodeArguments> <script> <hostArguments> --ui-socket <socket> --owner-pid <pid>`
in its home, with the home and resources variables set. It must:

- print `readyLine` once its UI socket listens,
- exit when `--owner-pid` exits,
- exit with 75 (`HostSupervisor.EXIT_LOCKED`) when someone else holds the home,
- write `host.lock` (`HostLockRecord`) with its socket and `protocol: 1` if
  other windows may attach to it.

`@argus/host`'s `startHost()` does all of this. Connect to `supervisor.socketPath`
with `:kit`'s `LocalTransport` and `:core`'s `LocalBackend`.

## The platform bridge

`PlatformBridge` answers the host's `platform.request` events (`notify`,
`open_external`, `open_path`, `reveal_in_finder`, `focus_ui`,
`close_device_popout`) and reports the window's focus and role (`ui.state`) and
banner clicks (`ui.notification_action`).

```kotlin
val bridge = PlatformBridge(scope, appName = "Proteus", notifier = trayNotifier(tray))
val backend = LocalBackend(supervisor.socketPath!!) { envelope -> scope.launch { bridge.handle(envelope) } }
bridge.attach(backend)                   // on every (re)connect
bridge.keepAwake(true)                   // Windows: no sleep while our host runs
```

Opening URLs and files and revealing them goes through `DesktopShell`
(`openUrl`, `openPath`, `reveal`, `os`); `FolderPicker.choose(title)` is the
system's folder dialog; `WindowsApi` has the Store-install check and keep-awake.
Secrets are not part of the bridge: the host keeps its own.

## Updates

`Updater` reads a feed, downloads this install's package, checks its SHA-256
and installs it: `msiexec /i … /passive` for an MSI, an AppImage replaces
itself, a `.deb` opens in the system installer. Store, dev and macOS installs
never update themselves (`installKind` returns null). An ARM64 install takes
the feed's `<kind>-arm64` package (`msi-arm64`, `deb-arm64`, `appimage-arm64`).

```kotlin
val updater = Updater(
  scope, version, build,
  feedUrl = UpdateFeed.url("https://proteus.houwert.dev/updates", channel),
  appName = "Proteus",                     // Proteus-1.2.0.msi in the download folder
  kind = Updater.installKind(dev = isDev),
  quit = { exitApplication() },
)
updater.start() // checks now, then every six hours; updater.state for the UI
```

The feed is the JSON `scripts/desktop/feed.ts` writes (see below and
[the format](desktop-app.md#updates)).

## Window, tray and storage

- `rememberSavedWindowState(WindowPrefs("com/example/app/window"))`: the main
  window's size, position and maximised state across launches.
- `FrameWindowScope.BridgeWindowFocus(bridge)`: lets the host bring the window
  forward and tells it when the window has focus.
- `ApplicationScope.AppTray(tray, icon, appName, onShow, onQuit)` and
  `trayNotifier(tray)` for banners through the tray icon.
- `AppDirs.data(name)` / `AppDirs.cache(name)`: `%APPDATA%`/`%LOCALAPPDATA%`,
  `~/Library/…`, `$XDG_CONFIG_HOME`/`$XDG_CACHE_HOME`.
- `FileKeyValueStore(file)`: a `:kit` `KeyValueStore` as one JSON file.
- `WindowShot.save(window, file)`: a window as a PNG, for screenshots without
  clicking.

## Browser and devices

`BrowserTab` is a session's Conductor-driven Chromium (screencast, address bar,
viewport presets, DevTools, input forwarded); `DevToolsWindows.Windows()` is
composed once beside the main window for its DevTools. `DeviceTab` lists the
host's devices and streams the one picked, with touch, keys and tools; iOS
shows only from a paired Mac (`showsOnThisPlatform`).

```kotlin
val state = BrowserState("com/example/app/runtime")  // the viewport persists here
val streams = RuntimeStreamHub(host)                 // one per HostStore
BrowserTab(
  host, sessionId, state, streams,
  project = BrowserProject(startUrl = previewUrl, presets = emptyList()),
  loadProject = { BrowserProject(previewUrl, emptyList()) },
  fallbackUrl = "https://example.com",
  onDevToolsOpened = { /* telemetry */ },
)

val picks = DevicePicks()
DeviceTab(picks, key = sessionId, saver = picturesSaver("Proteus"))
```

Both need the host's browser and device commands (`browser_view_*`,
`browser_*_event`, the device methods), which `@argus/host` serves.

## Packaging scripts

Run from the Argus checkout; every Argus name is a default an embedder
overrides:

| Script                              | For an embedder                                                                                                                       |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/build-desktop-host.ts`     | `--lean --platform <os-arch> --out <dir>` stages Node, the host bundles, node-pty and resources; add your own files to `<dir>` after. |
| `scripts/desktop/build-appimage.ts` | `--name` (the launcher in `bin/`), `--id` (.desktop file and icon), `--comment`, `--categories`, `--icon <png>`                       |
| `scripts/desktop/build-msix.ts`     | `--name` (also `<name>.exe`), `--description`, `--icon <png>`; identity from `MS_STORE_*` as for Argus                                |
| `scripts/desktop/feed.ts`           | `--name` (package prefix: `<name>-<version>-x64.msi`, `-arm64.msi`), `--updates <url>` (where the feed and packages are served)                     |
| `scripts/desktop/store-notes.ts`    | as is                                                                                                                                 |

The Gradle side (`compose.desktop { application { … } }`: package name,
upgrade UUID, menu group, resources) stays in the app's own `:desktop`, with
Argus's `clients/android/desktop/build.gradle.kts` as the model.

## What stays in Argus's `:desktop`

The three-panel shell and its slots, the sidebar, palette, git, code editor,
terminals, huddles, settings, onboarding, the app store wiring
(`DesktopAppStore`), the dev driver and Argus's telemetry catalog.
