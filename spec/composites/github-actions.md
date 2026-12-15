# GitHub Actions

A project's GitHub Actions runs in its git panel: the run list, one run's jobs, logs, annotations and artifacts, its workflow file, and rerunning, cancelling or starting a workflow by hand.

**Level:** composite<br>
**Leads:** both<br>
**Uses:** [Pull request detail](pull-request-detail.md) for the checks a pull request links to<br>
**Used by:** the git panel's Actions tab (desktop), the Actions row of a session's git screen (phones), and the [Actions run card](../components/actions-run-card.md), which opens its runs

## Anatomy

Status: observed

- **Run list:** the workflow, branch and status filters, then one row per run, newest first: status icon, title, workflow and run number, branch, and its duration while running or its age once done. The desktop adds Run Workflow and refresh in the list's header; the phones put Run workflow and the workflow file in the toolbar and load more runs at the foot.
- **Run:** title, status pill, workflow, run number, attempt, event and actor, the branch and commit, then Rerun (all or failed jobs) or Cancel and Open on GitHub. Below: Summary (the workflow file's job graph on the desktop, annotations), the jobs with their durations, and the run's artifacts.
- **Job log:** the job's steps, the failing one open, its lines numbered with warnings and errors marked; a search field and copy on the desktop.
- **Workflow file:** the workflow's definition at a run's commit or a typed branch or tag, read-only with line numbers.
- **Run workflow:** pick a workflow and a branch or tag, then answer the workflow's inputs (text, number, boolean, choice, environment), defaults filled in.

## States

Status: observed

| State                                | What shows                                                                           |
| ------------------------------------ | ------------------------------------------------------------------------------------ |
| No GitHub remote                     | An empty state saying the project has no GitHub remote                               |
| `gh` missing or signed out           | An empty state explaining how to install or sign in to `gh`                          |
| Loading                              | A spinner where the list goes                                                        |
| No runs                              | An empty state: the repository has no workflow runs yet                              |
| Runs                                 | The list, the newest run selected on the desktop                                     |
| Run queued or running                | Its status animates and the list and run refresh on their own; Cancel replaces Rerun |
| Run failed                           | Rerun offers all jobs or the failed ones; the failing job and step are marked        |
| Artifact expired                     | The row says so and offers no download                                               |
| Artifact over 8 MB (phones)          | The row says it's too big for a phone; the desktop saves any size                    |
| Workflow without `workflow_dispatch` | Run workflow says it can't be started by hand at that ref                            |
| Workflow inputs unreadable           | Run workflow starts it with no inputs, so it uses its own defaults, and says so      |

## Rules

Status: observed

- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given a project without a GitHub remote, when Actions opens, then it says so instead of failing silently. test `actions.test.ts#throws a clear error for a repo not on GitHub`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given a project whose `gh` is missing, when Actions opens, then it explains how to install it. test `actions.test.ts#explains a missing gh`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given runs, when the list shows, then it is newest first with each run's status, title, workflow, number, branch and duration or age. story `git/actions`
- [iPhone] [iPad] [Android] Given more runs than a page, when the list ends, then it offers the next page and keeps the older pages below. test `CiTest.kt#firstPageKeepsOlderPagesBelowIt`, test `CiTest.kt#aShortFirstPageIsTheWholeList`
- [iPhone] [iPad] [Android] Given a queued or running run, when it shows, then it refreshes on its own until it finishes. test `CiRunsTests.swift#activeStatusesPoll`, test `CiTest.kt#activeIsQueuedOrRunning`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given many devices showing Actions, when they poll, then they share one GitHub read per few seconds, revalidated with its ETag, and slow down when the rate limit runs low. test `actionsCache.test.ts#coalesces concurrent reads into one request`, test `actionsCache.test.ts#shares a young answer and revalidates an old one with its etag`, test `actionsCache.test.ts#slows down when the rate limit runs low`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given a rerun, cancel or dispatch, when it lands, then the next read is fresh rather than cached. test `actions.test.ts#reads a fresh run list after a rerun`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given a long job log, when it opens, then its tail shows without GitHub's timestamps and group markers. test `actions.test.ts#keeps the tail of a long log`, test `CiRunsTests.swift#stripsTimestampsAndGroupMarkers`, test `CiTest.kt#stripsTimestampsAndReadsMarkers`, story `git/actions/failed`
- [iPhone] [iPad] [Android] Given a run's annotations, when they show, then failures come before warnings and notices. test `CiRunsTests.swift#sortsAnnotationsBySeverity`, test `CiDispatchTest.kt#ordersAnnotationsBySeverity`, story `git/actions/run/failed`
- [iPhone] [iPad] [Android] Given an artifact over 8 MB, when the run shows, then it can't be saved on the phone and nothing is downloaded. test `actions.test.ts#refuses an artifact too big for a phone, before downloading it`, story `git/actions/artifacts`
- [Mac] Given the Mac attached to another computer's Argus, when an artifact is saved, then it lands on the Mac's disk, pulled in chunks, and the host's copy is removed even when the save fails or is cancelled. test `StagedArtifactDownloadTests.swift#pullsEveryChunkInOrderThenReleases`, test `StagedArtifactDownloadTests.swift#releasesAndLeavesNothingWhenAReadFails`, test `StagedArtifactDownloadTests.swift#releasesWhenCancelled`
- [iPhone] [iPad] [Android] Given a paired device with monitor access, when Actions shows, then it reads everything but offers no rerun, cancel or Run workflow; a scoped grant sees no Actions at all. test `capabilities.actions.test.ts#reads at monitor and acts at control`, test `capabilities.actions.test.ts#is denied to a scoped grant`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given a run, an open job or a workflow file, when it shows, then the route names it (`actions?run=&job=`, `actions/workflow-file?path=&ref=`), so back, forward and links return to it. test `ArgusRouteTests.swift#parsesGitRoutes`, test `ArgusRouteTests.swift#pathsRoundTrip`, test `ArgusRouteTest.kt#parsesGitRoutes`
- [Mac] Given the Actions tab, when it picks the newest run by itself or follows the route, then no step is added to history; only the user's picks are. no coverage: the route sync needs a click; GroveUIKit's tests cover which picks are the user's

## Interactions

Status: observed

- [Mac] [Windows/Linux] Given the run list, when the user clicks a run or a job, then it opens beside the list and the route follows. story `git/actions/failed`
- [iPhone] [iPad] [Android] Given the run list, when the user taps a run, then the run opens, and a job opens its log. story `git/actions/run`, story `git/actions/log`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given a run, when the user opens its workflow file, then the `actions/workflow-file` route shows the file at the run's commit. story `git/actions/workflow-file`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given Run workflow, when the user picks a workflow and types any branch or tag, then its inputs are read at that ref, defaults filled in, and Run sends only the answers given. test `CiRunsTests.swift#prefillsDefaults`, test `CiRunsTests.swift#sendsOnlyAnswers`, test `CiDispatchTest.kt#sendsOnlyFilledAnswers`, test `actions.test.ts#dispatches with the inputs as the JSON body`, story `git/actions/dispatch`
- [iPhone] [iPad] [Android] Given a required input left empty or a number that isn't one, when the user taps Run, then the field says what's wrong and nothing is sent. test `CiRunsTests.swift#flagsMissingAndBadAnswers`, test `CiDispatchTest.kt#flagsMissingRequiredAndBadNumbers`
- [iPhone] [iPad] Given a running run, when the user taps Cancel run, then a confirmation asks first ("Its jobs stop where they are."). no coverage: a tap on a confirmation
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given a failed rerun or cancel, when GitHub refuses, then its message shows. test `actions.test.ts#surfaces GitHub's message and records a failed rerun`

## Platform notes

Status: observed

- **Mac:** the tab is GroveUIKit's Actions view (shared with Grove), so it adds the job graph and log search; Argus supplies the data over the host's CI commands and keeps the route in step.
- **Phones:** artifacts are capped at 8 MB, since the file travels over the paired connection into the phone's share sheet.
- **Web:** no Actions view yet.

## Conformance

Status: observed

| Platform      | Status  | Notes                                                                |
| ------------- | ------- | -------------------------------------------------------------------- |
| Mac           | Leads   | GroveUIKit's Actions view from Grove 0.12                            |
| iPhone        | Leads   | List → run → job log, Run workflow in a sheet                        |
| iPad          | Matches | The iPhone screens                                                   |
| Windows/Linux | Matches | Follows the Mac: list beside the run, workflow file as its own route |
| Android       | Matches | Follows the iPhone                                                   |
| Web           | Missing | No Actions view in the web client                                    |

## Open questions

- Should the web client get Actions, and should run notifications reach the phones? Owner: @douwe

## Implementations

- Mac: `clients/apple/ArgusDesktop/Git/Actions/ActionsTab.swift`, `clients/apple/ArgusDesktop/Git/Actions/ArgusCIHost.swift`
- iPhone/iPad: `clients/apple/ArgusRemote/Screens/ActionsView.swift`, `clients/apple/ArgusRemote/Screens/ActionsRunView.swift`, `clients/apple/ArgusRemote/Screens/ActionsWorkflowViews.swift`
- Windows/Linux: `clients/android/desktop/src/main/kotlin/dev/houwert/argus/desktop/git/ActionsView.kt`
- Android: `clients/android/screens/src/commonMain/kotlin/dev/houwert/argus/app/screens/git/ActionsScreens.kt`
- Web: none
- Host: `packages/host/src/services/github/actions.ts`
