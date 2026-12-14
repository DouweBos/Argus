# Pull request detail

One pull request (or GitLab merge request): where it stands, what it says, who said what, and merging it. Opens from the Pull Requests list, a reference card, a pill, or a session's side panel.

**Level:** composite<br>
**Leads:** both<br>
**Uses:** [Reference cards](reference-cards.md)

## Anatomy

Status: confirmed by @douwe in conversation

1. **Header** — state badge (Open, Draft, Merged, Closed), title, then one meta line: avatar + author, `head → base` branch chips, "opened 3 weeks ago", `+3,567 −208` with a 5-segment size bar. The window title carries only `repo #number`, so the title is never shown twice.
2. **Tabs** — Overview, Guide, Commits, Checks, Files (renamed from Conversation; badges as today).
3. **Overview**, two columns from 900pt wide, one below:
   - **Main column** (max 760pt readable width):
     1. **Merge box** — one card that answers "can this merge?": a verdict row (icon, headline, one-line reason) with the primary action on its trailing edge, then three cells: Checks (`3 required pending` + progress bar), Reviews (`1 approval · 1 change requested` or `No reviews`), Comments (`2 unresolved`). Each cell opens its tab or scrolls to its entries.
     2. **Description card** — a header strip ("Last edited by X 2 weeks ago", Edit on the trailing edge while the viewer may edit it), then the PR body rendered as GitHub renders it (autolinks, task lists, `<details>` collapsed, HTML comments hidden). `#4435`, GitLab's `!4435` and Linear ids become pills with their title, like reference cards' pills; a linked PR's pill shows its state icon, and an issue's pill (`#123` on GitHub or GitLab) shows open or closed. Always shown in full. Reactions under it.
     3. **Comments header** — "Comments" and a segmented filter: All, Unresolved, Mine.
     4. **Composer** — above the timeline, as on GitHub: Write / Preview tabs, a markdown field, then Comment (primary) and, while open, Close pull request beside it.
     5. **Timeline** — oldest first, on a thin vertical rail that runs between the cards:
        - **Comment / review**: a card whose header strip has avatar, author, time, an "Author" badge when the commenter opened the PR, the review verdict badge, and a ⋯ menu (Copy link, Quote reply, View on GitHub). Body, then reactions: each emoji with its count, highlighted when it includes yours, and a smiley button that opens the reaction picker. Inline review comments as compact rows (file:line, first line, "View").
        - **Commits**: rows on the rail itself, not cards — commit icon, avatar, subject, time, short SHA and Copy on the trailing edge. Consecutive commits stay together.
        - **New since you last looked**: a "New" divider above the first entry newer than your last visit.
   - **Sidebar** (260pt), sections divided by hairlines: Activity since your last visit ("No new activity" or "3 new comments", which scrolls to the New divider), Reviewers (avatar, name, verdict icon or "requested"), Assignees, Labels, Linked issues (Linear / GitHub, as issue pills), Stacked on / Stacked by (PR pills), Branch (`head`, with Copy and Check out in a session), Participants (avatars). At the bottom, the lifecycle actions: Mark ready for review, Close pull request (danger).
   - Dropped from GitHub's sidebar: Projects, Milestone, Deployments, Archive, Lock — rarely set in practice; reachable through "Open on GitHub".

## States

Status: confirmed by @douwe in conversation

### Merge box verdict

| State                   | Icon / tone  | Headline             | Primary action                       |
| ----------------------- | ------------ | -------------------- | ------------------------------------ |
| Conflicts               | ✕ danger     | Merge conflicts      | Resolve in a session                 |
| Checks failing          | ✕ danger     | N checks failing     | View checks                          |
| Changes requested       | ✕ danger     | Changes requested    | —                                    |
| Checks pending          | ◔ warning    | N required pending   | —                                    |
| Review required         | ◔ warning    | Review required      | —                                    |
| Draft (otherwise green) | pencil muted | Draft                | Ready for review                     |
| Ready                   | ✓ success    | Ready to merge       | Merge                                |
| Merged                  | merge accent | Merged into `base`   | Delete branch (when it still exists) |
| Closed                  | ✕ muted      | Closed without merge | Reopen                               |

The worst state wins; the reason line lists the rest ("Also: draft, 3 checks pending").

### Description

| State      | What shows                                                                                                                                   |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Empty      | "No description provided." muted, no card; Edit beside it while the viewer may edit.                                                         |
| Any length | The full body, never folded.                                                                                                                 |
| Editing    | The card's body is the composer (Write / Preview) holding the markdown, with Save (primary) and Cancel; the header strip and reactions stay. |
| Saving     | Save shows progress and both buttons are disabled; a failure keeps the editor open with the error above it.                                  |

### Sidebar sections

| State         | What shows                                                                        |
| ------------- | --------------------------------------------------------------------------------- |
| Empty section | Its title and "None" muted (not hidden, so the layout doesn't shift between PRs). |
| Narrow window | Sidebar sections move under the merge box as one compact row of chips.            |

## Rules

Status: confirmed by @douwe in conversation

- Every comment shows in full, bots and repeated ones included: the timeline never folds or collapses comments. (confirmed by @douwe)
- The description is always shown in full, however long. (confirmed by @douwe)
- Overview shows no file list; changed files live on the Files tab only. (confirmed by @douwe)
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a PR body or comment with HTML comments or `<details>`, when it shows, then the comments are hidden and `<details>` is a collapsed disclosure, never raw markup. story `git/pull-request`, test `prText.test.ts#textBlocks`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given commits pushed between comments, when the timeline shows, then they are compact rows on the rail at their time, not cards. story `git/pull-request/timeline`, test `PullRequestOverviewTests.swift#commitsAreRowsAtTheirTime`, test `PullRequestTimelineTest.kt#commitsAreRowsAtTheirTime`, test `prOverview.test.ts#commitsAreRowsAtTheirTime`
- [Mac] [iPad] [Windows/Linux] [Web] Given a window 900pt or wider, when Overview shows, then the sidebar sits right of the main column. story `git/pull-request`, story `git/pull-request/narrow`; on iPad story `git/pull-request` and story `git/pull-request/narrow` rendered on an iPad Pro 13-inch
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given conflicts, failing checks and a draft at once, when the merge box shows, then the headline is the conflicts and the reason lists the rest. story `git/pull-request`, test `PullRequestOverviewTests.swift#conflictsWinAndReasonListsTheRest`, test `PullRequestVerdictTest.kt#conflictsWinAndReasonListsTheRest`, test `prOverview.test.ts#conflictsWinAndReasonListsTheRest`
- [Mac] [Windows/Linux] [Web] Given the detail is its own screen, when it shows, then the window title is `repo #number` and the title appears only in the header. story `git/pull-request`

## Interactions

Status: confirmed by @douwe in conversation

- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given the merge box, when the user clicks the Checks cell, then the Checks tab opens. no coverage: a click, which the gallery's still renders can't make
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a `#number` or Linear pill in the description, when clicked, then that PR or issue opens in Argus. test `EntityLinkTest.kt#pullRequestPillsCarryTheirState`, test `entityLink.test.ts#pullRequestPillsCarryTheirState`; the click itself has no coverage
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a `#123` that is a GitHub or GitLab issue, when the description shows, then it is a pill with the issue's title and an open or closed issue icon, and clicking it opens the issue on the code host in the browser. story `git/pull-request`, test `prText.test.ts#turns a GitHub issue into an external pill that opens on GitHub`, test `EntityLinkTests.swift#externalIssueCarriesItsURLAndState`, test `EntityLinkTests.swift#externalIssueRejectsAnythingButHTTP`, test `EntityLinkTest.kt#externalIssuesCarryTheirUrlAndState`, test `EntityLinkTest.kt#externalIssuesOpenOnlyTheWeb`; the click itself has no coverage
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a GitLab `!123` in the description, when it shows, then it is a merge request pill like a GitHub `#123` PR's. story `git/pull-request`, test `prText.test.ts#turns GitLab's !123 into a merge request pill and #123 into an issue pill`, test `EntityLinkTests.swift#nestedGitLabMergeRequestIsAPullRequest`, test `EntityLinkTest.kt#gitLabMergeRequestsInNestedGroupsParse`
- [Mac] [Windows/Linux] [Web] Given conflicts, when the user clicks Resolve in a session, then a session on the head branch starts with an agent asked to merge the base and resolve. no coverage: needs a live code host and a session
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a comment or the description, when the user picks a reaction, then it is added (or removed if already theirs) on GitHub and the count updates. test `PullRequestOverviewTests.swift#reactionsToggleTheViewersOwn`, test `prOverview.test.ts#reactionsToggleTheViewersOwn`; the write to the code host has no coverage
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a description the viewer may edit, when the user clicks Edit, changes the markdown and clicks Save, then a confirmation naming the host asks first, the body is replaced on the code host, and the card shows the new body. story `git/pull-request/editing`, test `PullRequestOverviewTests.swift#savingSendsTheBodyAndReloads`, test `PullRequestOverviewTests.swift#aFailedSaveComesBackForTheEditorNotTheBanner`, test `pullRequestDetail.test.ts#savingSendsTheBody`, test `pullRequestDetail.test.ts#aFailedSaveIsWordedForTheEditor`; the write to the code host has no coverage
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given the viewer may not edit the description (not its author or a maintainer, or a phone without control), when the description shows, then there is no Edit. story `git/pull-request/merged`, test `PullRequestOverviewTests.swift#editNeedsPermission`, test `PullRequestTimelineTest.kt#editNeedsPermission`, test `prOverview.test.ts#editNeedsPermission`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a written comment, when the user clicks Comment, then a confirmation naming the host and the pull request asks before it posts. no coverage: a click, which the gallery's still renders can't make
- [Mac] [Windows/Linux] Given the Guide tab, when it shows, then the review guide itself is in the tab (stops, notes, Ask), not a card linking to it. story `git/pull-request/guide`
- [Mac] [Web] Given an open PR whose repo is a project on the computer, when the user clicks Check out in a session under Branch, then the session on the head branch opens, started on that branch when there is none. test `pullRequestDetail.test.ts#checkOutReusesTheHeadBranchSession`, test `pullRequestDetail.test.ts#checkOutStartsOneOnTheExistingBranch`
- [Web] Given the Guide tab, when the user clicks a line number in a stop's hunk, writes a comment and finishes the review, then the comments and the verdict post to GitHub as one review. test `reviewGuide.test.ts#draftsPostAsInlineReviewComments`, test `pullRequestDetail.test.ts#postsTheReviewWithItsLineComments`; the write to the code host has no coverage
- [Web] Given the Guide tab, when the user asks about a stop, then a read-only agent's answer shows under it. test `pullRequestDetail.test.ts#asksAboutAStopAtTheHead`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a draft, when the user clicks Ready for review, then it is marked ready after a confirmation naming the host. no coverage: needs a live code host

## Platform notes

Status: confirmed by @douwe in conversation

- **iPhone, Android:** single column always; the merge box sits under the header and the sidebar is a "Details" section after the description. Resolve in a session is offered only when the host has the repo. Edit and Comment need control of the host.
- **Web:** two columns once the screen itself is 900px wide (not the browser window), chips below that; below it the merge box's cells stack and its action drops under the verdict. Check out in a session shows with control, on an open PR whose repo is a project. Edit and Comment need control of the host, as on the phone. The window title is the browser tab's title. Resolve in a session is offered only when the computer has the repo as a project, as on the phone.
- **Mac, iPhone, iPad:** a text block holding pills can't be selected, since SwiftUI's text selection stops the pills' outlines drawing; blocks without pills stay selectable.
- **iPad:** the iPhone's screen, but from 900pt wide its Overview takes the two columns with the 260pt sidebar; narrower (Slide Over, a narrow split) it stays one column.
- **All:** Activity reads "First visit" when there is no earlier visit to compare against. A `#123` that is an issue opens on GitHub or GitLab, since Argus has no screen for their issues. On GitLab, reviewers show "changes requested" only on GitLab 17 or later, "Last edited by" and reactions need a GitLab whose API has them, reactions show only GitHub's eight emoji. A merged pull request whose branch is gone offers no action.

## Conformance

Status: confirmed by @douwe in conversation

| Platform      | Status  | Notes                                                                                                                                                                                                           |
| ------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mac           | Leads   | Window title is the repo's short name and number (`luma #482`)                                                                                                                                                  |
| iPhone        | Leads   | One scrolling screen, no tabs: Guide link, Overview, then Checks and Files; Checks cell scrolls to the checks                                                                                                   |
| iPad          | Matches | The iPhone screen with the two-column Overview from 900pt                                                                                                                                                       |
| Windows/Linux | Matches | Follows the Mac: window title `luma #482`, the Guide tab pushes `/guide`, compact header strips and reaction row                                                                                                |
| Android       | Matches | Gallery stories `git/pull-request`, `/approved`, `/merged`, `/editing`, `/no-description` on the Screens page                                                                                                   |
| Web           | Drift   | Issue and GitLab `!123` pills aren't built (an `argus://external/issue` link shows as a plain link); no gallery story; Peacock's `PullRequestOverview` and `PullRequestGuide` stories render its pieces instead |

## Open questions

None.

## Implementations

- Mac: `clients/apple/ArgusDesktop/Git/PullRequests/`
- iPhone: `clients/apple/ArgusRemote/Screens/PullRequestView.swift`
- Windows/Linux: `clients/android/desktop/src/main/kotlin/dev/houwert/argus/desktop/git/PullRequestsView.kt`
- Web: `clients/argus-web/src/ui/ship/pullRequest/`
