# Session triage

How any list of sessions is split and ordered: what needs you first, then what's working, then the rest, with done and snoozed sessions folded away. Every list of sessions uses it: the sidebar, a project's list, Needs you.

**Level:** composite<br>
**Leads:** both<br>
**Uses:** [Session row](../components/session-row.md)<br>
**Used by:** [Sidebar](sidebar.md)

## Anatomy

Status: observed

A list of sessions in three groups, top to bottom:

1. **Needs you** — sessions waiting on the user.
2. **Active** — working sessions, then idle ones.
3. **Folded** — one "2 done · 1 snoozed" row; when unfolded, the done sessions (dimmed), then the snoozed ones.

Each session gets one attention that decides its group.

## States

Status: observed

### Attention

Checked in this order; the first that applies wins:

| Attention | When                                                                                                                                                                                                             |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Needs you | Setup failed; or a turn finished and nobody has opened the session since (and no new turn is running); or an agent is waiting on a permission, a question or a plan. Never for a session whose drive is missing. |
| Snoozed   | Snoozed until a time still to come.                                                                                                                                                                              |
| Working   | Setting up, pausing or resuming, an agent is running, or its pull request is open and watched.                                                                                                                   |
| Done      | Its status is set to Done, or (with no status set) its pull request is merged or closed.                                                                                                                         |
| Idle      | Anything else.                                                                                                                                                                                                   |

### Groups

| Group     | Contains           | Order                     | Shown                                                |
| --------- | ------------------ | ------------------------- | ---------------------------------------------------- |
| Needs you | Needs you          | Newest message first      | Always, first                                        |
| Active    | Working, then idle | Each newest message first | Always                                               |
| Folded    | Done, then snoozed | Each newest message first | Behind a "2 done · 1 snoozed" row, closed by default |

## Rules

Status: observed

- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given sessions that need you, work, idle, are done and are snoozed, when the list is triaged, then they split into needs you, active (working then idle) and folded (done then snoozed). test `SessionTriageTests.swift#sortsNeedsYouWorkingIdleAndFoldsTheRest`, test `SessionTriageTest.kt#sortsNeedsYouWorkingIdleAndFoldsTheRest`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given a snoozed or done session that needs you, when the list is triaged, then it is in Needs you. test `SessionTriageTests.swift#needingYouOutranksASnoozeAndDone`, test `SessionTriageTest.kt#needingYouOutranksASnoozeAndDone`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given an archived session, when the list is triaged, then it is in no group and only the Archived screen shows it. test `SessionTriageTests.swift#anArchivedSessionLeavesEveryList`, test `SessionTriageTest.kt#anArchivedSessionLeavesEveryList`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given a compare run whose slots have different attentions, when the list is triaged, then every slot sorts as the run's most urgent one. test `SessionTriageTests.swift#aCompareRunSortsAsItsMostUrgentSlot`, test `SessionTriageTest.kt#aCompareRunSortsAsItsMostUrgentSlot`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given a session with a set status and a pull request, when the list is triaged, then the set status decides whether it is done. test `SessionTriageTests.swift#aSetStatusBeatsThePullRequestAndAnOlderSettle`, test `SessionTriageTest.kt#aSetStatusBeatsThePullRequestAndAnOlderSettle`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given a snooze whose time has passed, when the list is triaged, then the session is no longer snoozed. test `SessionTriageTests.swift#aSnoozeInThePastIsOver`, test `SessionTriageTest.kt#aSnoozeInThePastIsOver`
- [iPhone] [iPad] [Android] Given a project's root checkout that is done or snoozed, when its project's list is triaged, then the root stays active, at the top. test `SessionTriageTests.swift#keepsTheRootOnTopAndNeverFoldsIt`, test `SessionTriageTest.kt#keepsTheRootOnTopAndNeverFoldsIt`
- [Mac] [iPhone] Given done and snoozed sessions, when the folded row shows, then its label names only the non-zero counts ("1 done", "2 snoozed", "1 done · 2 snoozed"). story `sessions/sidebar`
- [Mac] [iPhone] Given the folded row is open, when the done sessions show, then they are dimmed and the snoozed ones are not. no coverage: no story opens the folded row
- [Mac] [iPad] Given a search, when the list shows, then every match shows where it sits, folded or not. no coverage: no story searches

## Interactions

Status: observed

- [Mac] [iPhone] Given folded sessions, when the user clicks or taps the folded row, then it opens or closes, remembered per list. no coverage: fold toggling isn't tested

## Platform notes

Status: observed

- **iPhone, Android:** a project screen shows its needs-you sessions under a "Needs you" header, then a "Sessions" header before the active ones (only when both are non-empty). A phone has no cross-project Needs you list on that screen.
- **Mac, Windows/Linux, iPad sidebar:** see [Sidebar](sidebar.md) for how Needs you is listed across projects.

## Conformance

Status: observed

| Platform      | Status  | Notes                                       |
| ------------- | ------- | ------------------------------------------- |
| Mac           | Leads   |                                             |
| iPhone        | Leads   |                                             |
| iPad          | Matches |                                             |
| Windows/Linux | Matches | Shared triage from `:core`                  |
| Android       | Matches | Shared triage from `:core`                  |
| Web           | Missing | No triage: sessions are not split or folded |

## Open questions

- Should a project's root checkout fold away on the Mac like the iPhone keeps it pinned, or is the Mac's root-as-header already the equivalent? Owner: @DouweBos
- Should the web client get triage, or is it a monitoring view that doesn't need it? Owner: @DouweBos

## Implementations

- Mac, iPhone, iPad: `clients/apple/ArgusCore/Sources/ArgusCore/Sessions/SessionTriage.swift`
- Windows/Linux, Android: `clients/android/core/src/main/kotlin/dev/houwert/argus/core/sessions/SessionTriage.kt`
