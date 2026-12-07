# Argus for Windows and Linux

Argus for Windows and Linux is the Argus desktop app for those platforms, built
with Compose Multiplatform on the same Kotlin modules as the Android app. Like
[Argus for Mac](mac-app.md), it bundles the Node host and drives it over a
local channel: a named pipe on Windows, a Unix socket on Linux. It is in
development and not released yet.

## Features

| Feature                                                                      | Windows and Linux                  |
| ---------------------------------------------------------------------------- | ---------------------------------- |
| Projects, sessions, worktrees, setup and merge                               | Yes. Windows needs Git for Windows |
| Agents (Claude Code, Codex, ACP runners)                                     | Yes                                |
| Terminals and run commands                                                   | Yes. PowerShell on Windows         |
| Git client: staging, history, branches, pull requests, conflicts             | Yes                                |
| Code editor with diagnostics, hover and go to definition                     | Yes                                |
| Embedded browser with DevTools                                               | Yes                                |
| Android emulators                                                            | Yes                                |
| Device Tools: appearance, TalkBack, layout bounds, permissions, location     | Yes, for emulators and phones      |
| iOS simulators                                                               | Only from a paired Mac device host |
| Automations, inbox, Quick Run, teammates, usage, huddles, skills, blueprints | Yes                                |
| Remote access: pair the iPhone, Android and web apps                         | Yes                                |
| Mac app mirroring, Handoff, Xcode tooling, keep-awake setting                | No, Mac-only                       |
| Dictation                                                                    | Not yet                            |

## Install

| Platform | Package                                                                                                                                             | Updates                   |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Windows  | Microsoft Store                                                                                                                                     | The Store                 |
| Windows  | [`.msi`](https://argus.houwert.dev/updates/Argus-latest-x64.msi)                                                                                    | In-app updater, or winget |
| Linux    | [`.deb`](https://argus.houwert.dev/updates/Argus-latest-amd64.deb) or [`.AppImage`](https://argus.houwert.dev/updates/Argus-latest-x86_64.AppImage) | In-app updater            |

The links always fetch the newest stable release that built that package.

The MSI is signed through the SignPath Foundation (see
[Code signing policy](code-signing.md)); until that is approved it is unsigned
and Windows SmartScreen warns before the first launch. Linux packages are
unsigned.

## Updates

The direct-download builds read
`https://argus.houwert.dev/updates/desktop-<channel>.json` (`latest`, `beta` or
`alpha`), which the site serves from the newest GitHub release on that channel:

```json
{
  "version": "0.86.0",
  "build": 2042,
  "notes": "Markdown release notes",
  "packages": {
    "msi": {
      "url": "https://argus.houwert.dev/updates/Argus-0.86.0-x64.msi",
      "sha256": "…",
      "size": 123
    },
    "deb": { "url": "…", "sha256": "…", "size": 123 },
    "appimage": { "url": "…", "sha256": "…", "size": 123 },
    "msi-arm64": { "url": "…", "sha256": "…", "size": 123 }
  }
}
```

ARM64 packages sit under `msi-arm64`, `deb-arm64` and `appimage-arm64`, so
x64 installs read the feed as before and each install takes its own processor's.

The app downloads its package, checks the SHA-256 and installs it: `msiexec /i
… /passive` on Windows, an AppImage replaces itself, and a `.deb` opens in the
system installer. Store installs never run the updater.

## Building

The `:desktop` Gradle module in `clients/android` packages the app, on the
reusable [`:desktop-kit`](desktop-kit.md) library; the release
workflow drives it with these environment variables:

| Variable                 | What                                                             |
| ------------------------ | ---------------------------------------------------------------- |
| `ARGUS_DESKTOP_HOST_DIR` | The staged host (`pnpm build:desktop-host`), bundled as `host/`  |
| `ARGUS_DESKTOP_VERSION`  | `package.json`'s version without a pre-release suffix (`0.86.0`) |
| `ARGUS_BUILD_NUMBER`     | The workflow's run number + 2000, as on every other platform     |
| `ARGUS_UPDATE_CHANNEL`   | The feed the updater reads: `latest`, `beta` or `alpha`          |

```
pnpm build:desktop-host --platform win32-x64 --out /tmp/argus-host   # or linux-x64, on that OS
cd clients/android
ARGUS_DESKTOP_HOST_DIR=/tmp/argus-host ./gradlew :desktop:createReleaseDistributable
```

`pnpm smoke:host` boots the built host on a scratch home, attaches over the
local channel, opens a terminal and runs `git --version`; CI runs it on Linux
and Windows.

## Windows status

The Windows CI job is allowed to fail until its first green run, which should
confirm:

- The local channel's named pipe only accepts the signed-in user.
- ConPTY's `\r` line endings, and the PowerShell setup sentinel reporting each
  setup command's exit code.
- Multi-line arguments survive the trip through `claude.cmd`.
- Stopping a terminal or agent kills its whole process tree (`taskkill /T`).
- Secrets round-trip through DPAPI.
- Links fall back to a junction where a symlink needs admin rights.
- `where` resolves a CLI to its `.cmd` shim.
