# Conductor version

The Conductor group in Settings → Tools: which conductor CLI agents and Argus terminals use, the one bundled with Argus or a newer published version pinned by the user.

**Level:** component<br>
**Leads:** Mac

## Anatomy

Status: observed

1. **Picker**: "Conductor version", with Bundled (and its version) first, then every published stable version at or above the bundled one, newest first.
2. **Status line**: which conductor is in use, install progress, or the error.

## States

Status: observed

| State             | What shows                                                                 |
| ----------------- | -------------------------------------------------------------------------- |
| Bundled           | Bundled picked · "Using bundled conductor v0.37.0."                        |
| Installing a pin  | Picker disabled · spinner · "Installing conductor v0.38.0"                 |
| Pinned and ready  | The version picked · "Using pinned conductor v0.38.0"                      |
| Install failed    | The version picked · the error and "Using bundled v0.37.0."                |
| Registry offline  | Bundled or the pin picked · the registry error                             |
| Stale pin dropped | Bundled picked: an Argus update bundled a newer conductor than the old pin |

## Rules

Status: confirmed by @DouweBos in the conductor 0.37 upgrade request

- [Mac] [Windows/Linux] Given a pin older than the bundled conductor, when Argus starts, then the pin is cleared and the bundled conductor is used. test `override.test.ts#drops a pin older than the bundled version and links current to it`
- [Mac] [Windows/Linux] Given a pin newer than the bundled conductor that is installed, when Argus starts, then the pin stays in use. test `override.test.ts#keeps a newer installed pin and links current to it`
- [Mac] [Windows/Linux] Given any conductor in use, when it changes, then `~/.argus/conductor/current` points at it. test `current.test.ts#creates the link, then swaps it to a new version`
- [Mac] [Windows/Linux] Given an agent or an Argus terminal starts, when it runs `conductor`, then it finds it through `~/.argus/conductor/current/bin`, and no `~/.argus/conductor/<version>/bin` left on an inherited PATH. test `current.test.ts#drops versioned conductor dirs and puts current/bin first`
- [Mac] [Windows/Linux] Given several installed versions, when the version in use settles, then all but it and the newest other install are deleted. test `current.test.ts#keeps the active version and the newest other one`
- [Mac] Given an upgrade of conductor or Argus, when conductor drives a Mac app, then it uses its driver at `~/.conductor/macos-ax/ConductorAX.app`, so Accessibility and Screen Recording aren't asked for again. no coverage: macOS permission prompts can't be tested in CI

## Interactions

Status: observed

- [Mac] Given the picker, when the user picks a version, then it installs from npm into `~/.argus/conductor/<version>/` and is used once ready; Bundled reverts to the bundled conductor. no coverage: no gallery story for Settings → Tools yet

## Platform notes

Status: observed

- **iPhone, iPad, Android, Web:** Not applicable: the conductor belongs to the computer running the host, and pinning it from a phone would install software on that computer.

## Conformance

Status: observed

| Platform      | Status         | Notes                                                                               |
| ------------- | -------------- | ----------------------------------------------------------------------------------- |
| Mac           | Leads          |                                                                                     |
| iPhone        | Not applicable | See platform notes                                                                  |
| iPad          | Not applicable | See platform notes                                                                  |
| Windows/Linux | Drift          | The host rules hold, but Settings has no Conductor version picker; it uses Bundled. |
| Android       | Not applicable | See platform notes                                                                  |
| Web           | Not applicable | See platform notes                                                                  |

## Open questions

- Should Windows/Linux get the picker? Owner: @DouweBos

## Implementations

- Mac: `clients/apple/ArgusDesktop/Settings/ConductorVersionSection.swift`
- Host: `packages/host/src/services/conductor/override.ts`, `packages/host/src/services/conductor/current.ts`
