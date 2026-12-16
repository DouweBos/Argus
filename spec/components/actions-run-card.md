# Actions run card

A live card for one GitHub Actions run: workflow, status, its jobs and how long it has taken, refreshing until the run finishes. It shows under a chat message that links a run, under a shell tool call that watches one (`gh run watch`), and its job rows also make up the live checks of a pull request card.

**Level:** component<br>
**Leads:** both<br>
**Uses:** [GitHub Actions](../composites/github-actions.md) for the run screen it opens and the host's shared, ETag-cached reads<br>
**Used by:** [Reference cards](../composites/reference-cards.md), [Tool call card](tool-call-card.md)

## Anatomy

Status: confirmed by @DouweBos in conversation, 2026-12-15

1. **Header:** the run's status icon (animated while queued or running), the workflow name and `#number`, then its elapsed time on the trailing edge: ticking while it runs, the total once it's done, "Queued 2m" while it waits.
2. **Subtitle:** the run's title (commit message or pull request title), one line, then the branch and the event (`push`, `pull_request`, `workflow_dispatch`, a rerun's `attempt 2`).
3. **Progress:** one bar split into a segment per job, each coloured by its state, and "3 of 7 jobs done" beside it. Shown while the run is queued or running.
4. **Job rows**, at most 5, in this order: failed, running, queued, then passed and skipped. Each row: status icon, job name, and its duration (ticking while it runs). A running job's row adds its current step ("Build · step 4 of 9"); a failed job's adds the step that failed.
5. **More jobs:** "N more jobs" after the fifth row, which expands the rest in place; "Show fewer" after the expanded rows folds them again.
6. **Footer:** when the card can't read the run, Open on GitHub. No rerun or cancel here; those stay on the run screen.

### Job rows in a pull request card

A pull request card whose checks are pending or failing grows the same job rows and progress bar under its existing line (number, title, state, checks summary, review): one row per check on the head commit, ordered and capped like a run's jobs. A check from GitHub Actions is its job's row (workflow and job name, current or failing step); a check from elsewhere (a deploy preview, a status context) is the same row with its name and description and no step. Once every check passes, the rows fold away and only "Checks passed" stays, as today.

## States

Status: confirmed by @DouweBos in conversation, 2026-12-15

| State                            | What shows                                                                                                                             |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Loading                          | A placeholder of the card's height, no spinner, as for every reference card                                                            |
| Queued                           | Queued icon, "Queued 2m", the progress bar empty, the jobs as queued rows (or "Waiting for a runner" when GitHub lists none yet)       |
| In progress                      | Animated icon, ticking elapsed time, progress bar and the job rows, the running jobs with their current step                           |
| Success                          | Success icon, total duration, "7 jobs passed" in place of the bar; the job rows fold away and the row expands them                     |
| Failure                          | Failure icon, total duration, the failed jobs first with their failing step, the rest folded into "N more jobs"                        |
| Cancelled                        | Cancelled icon (muted), total duration, the jobs that finished keep their state and the rest show as cancelled                         |
| Skipped or neutral               | Muted icon and the total duration, jobs folded, like success                                                                           |
| Rerun                            | A finished run that is rerun goes back to Queued with the new attempt in its subtitle, and refreshes again                             |
| `gh` missing or signed out       | One compact row: the run's icon, the link's text, "Sign in to `gh` to follow this run", and Open on GitHub                             |
| Run not found or no access       | One compact muted row: the link's text and "Can't read this run", and Open on GitHub                                                   |
| Host unreachable or rate-limited | The last state read stays, with "Updated 3m ago" in the header; elapsed time stops ticking until a read lands                          |
| Rate-limited before any read     | One compact row: "Can't read this run right now" and Open on GitHub, retrying every 10 seconds; the card replaces it once a read lands |
| Scoped grant                     | The pill only, no card and no further reads, since the grant can't read Actions; a pull request card keeps its line without check rows |

## Rules

Status: confirmed by @DouweBos in conversation, 2026-12-15

- Agents learn the link from the reference style in their system prompt, which names Actions runs and gives the `argus://actions/<owner>/<repo>/runs/<id>` form, since no Argus tool returns one; bare run URLs are linked for them.
- Telemetry: the host counts each card's first read of a run (where it was linked from: message or tool call; run or pull request checks; read, no `gh`, not found or rate-limited), linked run URLs join the kinds of the chat links count, and opening a card counts as a reference card opened with kind `ci_run`. Never the repository, branch, workflow or run names.
- One run makes one card, wherever it is linked from (a message, a tool call, two links in one message); its identity is the repository and the run id, not the attempt.
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a link to a run, written as `argus://actions/<owner>/<repo>/runs/<id>` or as the session-scoped `argus://sessions/<s>/git/actions?run=<id>`, when the message shows, then it is a pill with the Actions icon and an Actions run card under the message. test `entityLink.test.ts#names a run by repository, or by session, once per run`, test `EntityLinkTests.swift#namesARunByRepositoryOrSessionOncePerRun`, test `EntityLinkTest.kt#actionsRunsAreNamedByRepositoryOrSessionOncePerRun`, story `transcript/ci-run-card`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given an agent that writes a bare `https://github.com/<owner>/<repo>/actions/runs/<id>` (with or without `/job/<id>` or `/attempts/<n>`), bare or as a markdown link's target, when its turn ends, then Argus turns it into the run's pill, as it does for pull request URLs; a markdown link keeps the agent's label. test `linkReferences.test.ts#linkReferences`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a shell tool call running `gh run watch <id>` or `gh pr checks <n> --watch` (`-R owner/repo` or the session's GitHub remote), when the call shows, then the run's card, or the pull request's card with its checks, sits under the tool call card from the moment the call starts, open or collapsed. test `entityLink.test.ts#watchedCi`, test `WatchedCiTests.swift#ignores`, test `EntityLinkTest.kt#watchedCiReadsWatchCommands`, story `transcript/ci-watch`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a run that is queued or in progress, when its card is on screen, then it reads the run and its jobs again every 10 seconds, through the same shared, ETag-cached reads as the Actions tab, and backs off when the rate limit runs low. test `ciCard.test.ts#polls while the run or a job is queued or running`, test `CiCardsTests.swift#refreshesWhileQueuedOrRunning`, test `CiCardsTest.kt#readsWhileGoingAndOnceWhenFinished`, test `actionsCache.test.ts#slows down when the rate limit runs low`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a run that has finished, when its card shows, then it reads once and stops refreshing; a transcript reopened days later costs one cached read per run. test `ciCard.test.ts#stops once the run finishes or can't be read`, test `CiCardsTests.swift#readsOnceWhenFinished`, test `CiCardsTest.kt#readsWhileGoingAndOnceWhenFinished`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a card scrolled off screen, a minimised or covered window, a hidden tab or a backgrounded phone, when the run is still going, then the card stops reading until it's visible again, and reads at once when it is. test `ciCard.test.ts#keeps reading an active card only while it is visible`, test `CiCardsTests.swift#readsOnlyWhileSeen`, test `CiCardsTest.kt#readsWhileGoingAndOnceWhenFinished`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a grant scoped to one session, when a card's read is refused, then only the pill shows and the card never reads again. test `ciCard.test.ts#hides the card for a scoped grant`, test `CiCardsTests.swift#aScopedGrantHidesTheCard`, test `CiCardsTest.kt#aScopedGrantHidesTheCardAndNeverReadsAgain`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a run rate-limited before its first read, when its card shows, then it says it can't read the run right now, keeps retrying every 10 seconds and becomes the card once a read lands. test `ciCard.test.ts#shows the retry row when rate-limited before any read`, test `CiCardsTest.kt#rateLimitedBeforeAnyReadShowsAndKeepsRetrying`, story `transcript/ci-run-card`
- [Mac] [iPhone] [iPad] Given a turn whose work log is folded, when it watched CI with `gh run watch` or `gh pr checks --watch`, then the watched card shows under the folded row, and under its tool call once unfolded, never twice. test `CiCardsTests.swift#foldedTurnKeepsItsCiWatches`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a running job, when a second passes, then its elapsed time and the header's tick on the device without a read. test `ciCard.test.ts#ticks a running job and has no duration before it starts`, test `CiCardsTests.swift#formatsElapsedTime`, test `CiCardsTest.kt#elapsedTicksWhileRunningAndTotalsWhenDone`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a pull request card whose checks are pending or failing, when it shows, then it lists the checks as the same job rows with the same progress bar, refreshing by the same rules until no check is pending. test `actionsCard.test.ts#reads Actions checks through their jobs and keeps other checks and statuses`, test `CiCardsTests.swift#listsChecksOnlyWhenPendingOrFailing`, test `CiCardsTest.kt#checksReadWhileAnyCheckIsPending`, story `transcript/ci-checks-card`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a run in a repository that no project on this computer has, when its card shows, then it still reads the run through `gh` by owner and repo. test `actionsCard.test.ts#names the running step and the failed one`
- [iPhone] [iPad] [Android] [Web] Given a paired device with monitor access, when the card shows, then it reads and refreshes like on the desktop. test `capabilities.actions.test.ts#reads at monitor and acts at control`

## Interactions

Status: confirmed by @DouweBos in conversation, 2026-12-15

- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given a run card, when the user clicks or taps it, then the run opens in the Actions route (`git/actions?run=`) of the session the transcript belongs to when it is in the run's repository, otherwise of that repository's project. test `actionsCard.test.ts#opens in the transcript's session when it is in the run's repository`, test `CiCardsTests.swift#opensInTheSessionOrOnGitHub`, test `CiCardsTest.kt#opensInTheSessionOrOnGitHub`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given a job row, when the user clicks or taps it, then the run opens with that job's log (`git/actions?run=&job=`). no coverage: a tap, which the gallery's still renders can't make
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a run in a repository no project has, when the user opens it, then it opens on GitHub in the browser. test `ciCard.test.ts#prefers the run's url and falls back to the repository`, test `CiCardsTests.swift#opensInTheSessionOrOnGitHub`, test `CiCardsTest.kt#opensInTheSessionOrOnGitHub`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a check row from outside GitHub Actions in a pull request card, when the user opens it, then its details page opens in the browser; the rest of the card opens the pull request's Checks tab. story `transcript/ci-checks-card`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a pull request card showing live check rows, when the user opens the rest of the card, then the pull request opens on its Checks tab (`?tab=checks`; the phones scroll to the checks). test `ArgusRouteTests.swift#pullRequestReferenceOpensOnChecks`, test `ArgusRouteTest.kt#pathsRoundTrip`, test `route.test.ts#reads and builds a pull request's tab`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given "N more jobs" or a finished run's folded jobs, when the user clicks it, then the rows expand in place without opening the run, and "Show fewer" folds them again. test `ciRows.test.ts#expands every row in place and can fold them again`, test `CiCardsTest.kt#expandedRowsFoldBackWithShowFewer`, test `CiCardsTests.swift#capsRowsAtFiveAndCountsTheRest`, story `transcript/ci-run-card`
- [Mac] [Web] Given a card, when the user tabs to it and presses Return, then the run opens. no coverage: keyboard steps aren't tested yet

## Platform notes

Status: confirmed by @DouweBos in conversation, 2026-12-15

- **Web:** has no Actions view yet, so a run card, a job row and a run pill open the run on GitHub; the card itself is the same.
- **iPhone:** the Assistant sheet shows pills only, so no run cards there, like every reference card.
- **Mac, Windows/Linux, web:** capped at the transcript's reading width; **iPhone, Android:** full width under the bubble or tool call.
- **Windows/Linux:** draws Android's card views; it has no gallery of its own, so Android's stories stand for it.

## Conformance

Status: confirmed by @DouweBos in conversation, 2026-12-15

| Platform      | Status  | Notes                                                          |
| ------------- | ------- | -------------------------------------------------------------- |
| Mac           | Leads   |                                                                |
| iPhone        | Leads   | `tab=commits` and `tab=files` open the pull request at its top |
| iPad          | Matches | The iPhone's views                                             |
| Windows/Linux | Matches | Android's views                                                |
| Android       | Matches |                                                                |
| Web           | Matches | Opens runs on GitHub, as its platform note says                |

## Open questions

- None open. Settled with @DouweBos on 2026-12-15: the card is read-only (no Rerun failed jobs), only agents' messages and tool calls get cards (not the user's own messages), and the phones don't notify when a watched run finishes.

## Implementations

- Mac: `clients/apple/ArgusDesktop/Shell/Transcript/MacReferenceCards.swift`, `clients/apple/ArgusUI/Sources/ArgusUI/Views/Actions/CiLiveCards.swift`, `clients/apple/ArgusUI/Sources/ArgusUI/Views/Actions/CiCardViews.swift`
- iPhone/iPad: `clients/apple/ArgusRemote/Screens/PhoneReferenceCards.swift`, the same ArgusUI views
- Windows/Linux, Android: `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/transcript/CiRunCardViews.kt`, `clients/android/screens/src/commonMain/kotlin/dev/houwert/argus/app/screens/references/CiCardResolvers.kt`
- Web: `packages/peacock/src/components/CiRunCard/`, `clients/argus-web/src/ui/transcript/CiReferenceCards.tsx`, `clients/argus-web/src/ui/transcript/WatchedCiCard.tsx`
- Host: `packages/host/src/services/github/actionsCard.ts`, `packages/host/src/services/agent/conversation/linkReferences.ts`
