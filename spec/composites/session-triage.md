# Session triage

How any list of sessions is split and ordered: what needs you first, then what's working, then the rest, with done and snoozed sessions folded away. Every list of sessions uses it: the sidebar, a project's list, Needs you.

**Level:** composite
**Leads:** both
**Uses:** [Session row](../components/session-row.md)
**Used by:** [Sidebar](sidebar.md)

## Attention

Each session gets one attention, checked in this order (the first that applies wins):

| Attention | When                                                                                                                                                                                                             |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Needs you | Setup failed; or a turn finished and nobody has opened the session since (and no new turn is running); or an agent is waiting on a permission, a question or a plan. Never for a session whose drive is missing. |
| Snoozed   | Snoozed until a time still to come.                                                                                                                                                                              |
| Working   | Setting up, pausing or resuming, an agent is running, or its pull request is open and watched.                                                                                                                   |
| Done      | Its status is set to Done, or (with no status set) its pull request is merged or closed.                                                                                                                         |
| Idle      | Anything else.                                                                                                                                                                                                   |

Needs you beats snoozed and done: a snoozed or done session that needs you shows as needing you.

## Groups

| Group     | Contains           | Order                     | Shown                                                |
| --------- | ------------------ | ------------------------- | ---------------------------------------------------- |
| Needs you | Needs you          | Newest message first      | Always, first                                        |
| Active    | Working, then idle | Each newest message first | Always                                               |
| Folded    | Done, then snoozed | Each newest message first | Behind a "2 done · 1 snoozed" row, closed by default |

## Rules

- Archived sessions are in no group; they only show on the Archived screen.
- A compare run's slots sort as the run's most urgent slot, so they stay together under one header.
- A project's root checkout never folds away: it stays active, at the top of its project, whatever its attention.
- The folded row's label names only non-zero counts: "1 done", "2 snoozed", "1 done · 2 snoozed".
- Unfolded done sessions are dimmed; snoozed ones are not.
- While searching, every match shows where it sits, folded or not.

## Platform notes

- **iPhone, Android:** a project screen shows its needs-you sessions under a "Needs you" header, then a "Sessions" header before the active ones (only when both are non-empty). There is no cross-project Needs you list on a phone's project screen.
- **Mac, Windows/Linux, iPad sidebar:** see [Sidebar](sidebar.md) for how Needs you is listed across projects.

## Conformance

| Platform      | Status  | Notes                                       |
| ------------- | ------- | ------------------------------------------- |
| Mac           | Leads   |                                             |
| iPhone        | Leads   |                                             |
| iPad          | Matches |                                             |
| Windows/Linux | Matches | Shared triage from `:core`                  |
| Android       | Matches | Shared triage from `:core`                  |
| Web           | Missing | No triage: sessions are not split or folded |

## Implementations

- Mac, iPhone, iPad: `clients/apple/ArgusCore/Sources/ArgusCore/Sessions/SessionTriage.swift`
- Windows/Linux, Android: `clients/android/core/src/main/kotlin/dev/houwert/argus/core/sessions/SessionTriage.kt`
