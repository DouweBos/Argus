# Scratch pads

One-off agent sessions that belong to no project: a folder of their own for quick questions, research and throwaway work. Listed apart from the projects, created with one click, and triaged like any other session.

**Level:** composite<br>
**Leads:** both<br>
**Uses:** [Session row](../components/session-row.md), [Session triage](session-triage.md)<br>
**Used by:** [Sidebar](sidebar.md)

## Anatomy

Status: observed

1. **Header** — "Scratch pads", with a + (New scratch pad) on the desktop.
2. **Pads** — one row per pad that isn't archived, split by [Session triage](session-triage.md) on the desktop: needs you, active, then a folded row for done and snoozed pads.
3. **New scratch pad** (phones) — a row at the end of the section.

A pad that needs you is also listed in the sidebar's Needs you section, captioned "Scratch pad" (see [Sidebar](sidebar.md)).

## States

Status: observed

| State                          | What shows                                                             |
| ------------------------------ | ---------------------------------------------------------------------- |
| No pads, desktop               | The header and its + (hidden while searching or filtered to a project) |
| No pads, phone with control    | The header and the New scratch pad row                                 |
| No pads, phone without control | Nothing                                                                |
| A pad's turn finished, unread  | Its row has the unread dot, and it is listed under Needs you too       |
| The pad was opened             | Its unread clears on every client, so it leaves Needs you              |
| Archived pad                   | Not listed; only the Archived screen shows it                          |

## Rules

Status: observed

- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given a scratch pad that is unread, when a client opens it and the host reports the change, then every client reloads the pads and the pad is no longer unread, so it leaves Needs you. test `SessionsOutsideProjectsTests.swift#scratchPadChangeReloads`, test `HostStoreTest.kt#aScratchPadsChangeReloadsTheScratchPads`
- [Mac] [iPad] Given a scratch pad that needs you, when the sidebar shows, then it is listed under Needs you captioned "Scratch pad" and also under Scratch pads. no coverage: the sidebar fixtures have no scratch pad that needs you
- [iPhone] [Android] Given an archived scratch pad, when the pads are listed, then it is left out. no coverage: the phone's project list has no story with an archived pad

## Interactions

Status: observed

- [Mac] Given the Scratch pads header, when the user clicks +, then a new pad named "Scratch pad N" is created and opened. no coverage: creating a pad isn't tested
- [iPhone] [Android] Given control of the computer, when the user taps New scratch pad, then a pad is created and its chat opens. no coverage: creating a pad isn't tested
- [iPhone] [Android] Given a pad in the list, when the user taps it, then its chat opens. no coverage: opening a pad isn't tested
- [Mac] Given a pad, when the user opens its context menu, then it offers Rename Scratch Pad and Delete Scratch Pad besides the usual session actions. story `sessions/delete-scratch-pad-sheet`
- [iPhone] [Android] Given control of the computer, when the user swipes a pad, then Delete asks for confirmation and deletes it. no coverage: swipe actions aren't rendered in the gallery

## Platform notes

Status: observed

- **iPhone, Android:** a pad is a plain row with its name and the scratch pad icon, in the projects list, and opens straight into its chat; there is no status dot or triage on it.

## Conformance

Status: observed

| Platform      | Status     | Notes                                                                        |
| ------------- | ---------- | ---------------------------------------------------------------------------- |
| Mac           | Leads      |                                                                              |
| iPhone        | Leads      |                                                                              |
| iPad          | Drift      | The sidebar has no Scratch pads section; pads show only in the projects list |
| Windows/Linux | Drift      | The sidebar has no Scratch pads section                                      |
| Android       | Matches    |                                                                              |
| Web           | Unverified |                                                                              |

## Open questions

- Should a phone's pad rows show the status dot and triage like a session, so a pad that needs you is visible there? Owner: @DouweBos

## Implementations

- Mac: `clients/apple/ArgusDesktop/Shell/Sidebar/SidebarView.swift`
- iPhone, iPad: `clients/apple/ArgusRemote/Screens/ProjectsView.swift`
- Android: `clients/android/screens/src/commonMain/kotlin/dev/houwert/argus/app/screens/home/HomeScreen.kt`
- Shared reload: `clients/apple/ArgusCore/Sources/ArgusCore/Stores/HostStore+Data.swift`, `clients/android/core/src/main/kotlin/dev/houwert/argus/core/stores/HostStoreData.kt`
