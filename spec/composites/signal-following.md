# Following in signal triggers

A signal trigger can follow specific things: a Slack thread or channel, a pull request, a Linear issue or a Linear project. It fires on what happens there, not only on events across the automation's projects. A teammate keeps its own duties' follow lists up to date when you send it a link. It can also edit its own duties and soul when you ask, so you never open settings just because a feature shipped.

**Level:** composite<br>
**Leads:** both<br>
**Uses:** [Reference cards](reference-cards.md)<br>
**Used by:** none yet

## Anatomy

Status: confirmed by @douwe in conversation 2026-12-15

- **New signal events**, next to the existing ones in the signal trigger editor:

  | Event                  | Source | Fires when                                                                  |
  | ---------------------- | ------ | --------------------------------------------------------------------------- |
  | **New reply**          | Slack  | A followed thread gets a reply                                              |
  | **New message**        | Slack  | A followed channel gets a message                                           |
  | **Mentions a feature** | Slack  | A message in a channel the bot is in contains a followed PR's feature terms |
  | **New comment**        | GitHub | A followed PR gets a comment or review                                      |
  | **New issue**          | Linear | An issue is opened in a followed Linear project                             |
  | **New comment**        | Linear | A followed issue gets a comment                                             |

- **Following**, a section of the signal trigger editor below Events. It has one row per followed item:
  - a leading source icon and the title (the thread's first line, `#channel`, the PR, issue or project title)
  - a subtitle: the reason (one line, e.g. "feedback on the new checkout flow"), the feature terms for a PR, and when the follow ends
  - items derived from another one (a PR's linked issues and their projects) indented under it, with "via #1234"
  - a trailing menu: Open, Extend, Stop following
  - **Add** pastes a link
- **Runs**, the existing choice, gains **Once a day at a set time**, next to One per event and One for everything new. Events wait, and a single run at that time gets all of them.
- **Self-change line** in the teammate's conversation. When it changes one of its duties or its soul, its reply carries a compact line ("Now following #checkout-feedback until 29 Dec") with **Undo**, like the Assistant's changes.
- **Catch up.** Following something new offers to look back. The follow line carries **Catch up**, and the teammate or Assistant asks "Want me to look for feedback so far?" in its reply. Accepting starts one run of that duty, handed everything up to now on the new items. (confirmed by @douwe)
- **Feedback Watcher** in the teammate gallery: one duty with a signal trigger on the events above, running once a day at 09:00. It summarises feedback per feature in its report and turns what needs fixing into proposals in the Inbox.
- **Front desk hand-off.** Tag Argus in a Slack thread with a follow request ("@Argus keep an eye on this") and the front desk doesn't follow anything itself. It passes the request to the teammate already following related items, and that teammate makes the change on its own duty. When it can't tell which teammate, it shows you a message only you can see, with a button per teammate that has a signal duty. (confirmed by @douwe)

## States

Status: confirmed by @douwe in conversation 2026-12-15

| Followed item | What shows                                                                               |
| ------------- | ---------------------------------------------------------------------------------------- |
| Active        | Row as above                                                                             |
| Ending soon   | Subtitle reads "ends tomorrow"; Extend is the first menu item                            |
| Ended         | Moves to an **Ended** group, dimmed; kept 30 days, then dropped                          |
| Unreachable   | Warning glyph and why: "Argus isn't in #channel", "PR not found", "Linear not connected" |

| Following section   | What shows                                                                     |
| ------------------- | ------------------------------------------------------------------------------ |
| Empty               | "Send @handle a Slack thread, a channel or a pull request to follow." with Add |
| Monitor-only device | List only, no Add or row menu                                                  |

## Rules

Status: confirmed by @douwe in conversation 2026-12-15

- [Mac] [iPhone] Given a followed item, when something happens there, then the signal fires for it whatever the automation's projects and labels are. Those filters apply only to events from outside the follow list. test `follows.test.ts#fires on a followed item whatever the labels, and never on what came before`
- [Mac] [iPhone] Given an item added to Following, when the trigger next polls, then nothing that already happened there fires, like turning a signal trigger on. test `follows.test.ts#fires on a followed item whatever the labels, and never on what came before`
- [Mac] [iPhone] Given a follow just added, by you, a teammate or the Assistant, when it is confirmed, then the confirmation offers **Catch up** once per follow request (one offer covering every item in it). It never starts on its own. test `catchUp.test.ts#offers Catch up once per follow request, covering every item in it`, test `assistantUpkeepTools.test.ts#offers Catch up after a follow and starts it on the user's yes, linking the run` (confirmed by @douwe)
- [Mac] [iPhone] Given Catch up accepted, when its run starts, then it is one run of the duty handed what already happened on the new items: a thread's replies, a channel's messages since the PR merged (or 30 days for anything else), a PR's comments and reviews, and a Linear project's or issue's open issues and comments. A PR's feature terms are also searched through the Slack MCP server over the same window, and the run stays inside Argus like every followed run. Later polls still skip what Catch up already covered. test `catchUp.test.ts#starts one followed run handed what already happened, and later polls skip it`, test `catchUp.test.ts#looks at a channel since the followed PR merged, its linked issue from the start`, test `followedRun.test.ts#keeps a catch-up inside Argus, events or not, and searches Slack over its window`, test `followedRun.test.ts#marks a catch-up run followed even when it found nothing` (confirmed by @douwe)
- [Mac] [iPhone] Given a Catch up request from anyone but you, when the teammate handles it, then it goes to you to accept, like any change that isn't yours: it spends the runner. test `catchUp.test.ts#holds a teammate's catch-up for anyone but its owner until the owner accepts` (confirmed by @douwe)
- [Mac] [iPhone] Given a message from you naming a thread, channel, PR, issue or project and asking the teammate to watch it, when it answers, then the item is in Following on the duty it picked (its only signal duty, or the one it names in its reply). It gets a reason and an end date (default 14 days). test `selfChange.test.ts#follows on its only signal duty with a line, and Undo puts it back`
- [Mac] [iPhone] Given a PR to follow, when it is added, then the teammate stores feature terms derived from the PR (title, linked issue, user-facing names, changed areas). Each linked Linear issue is followed too, and so is the project each issue belongs to. These are listed under the PR and end with it. test `follows.test.ts#follows a PR with its linked issue, turns its events on and ends in 14 days`
- [Mac] [iPhone] Given a run with a followed PR's feature terms and a Slack MCP server configured, when it starts, then it is told to search Slack for those terms since the last run, across the public and private channels your account can read, never DMs or group DMs. Without one, only **Mentions a feature** from the bot's channels covers them. test `followedRun.test.ts#tells the run its work stays inside Argus, and to search Slack only with a Slack MCP server`
- [Mac] [iPhone] Given a message to the teammate from anyone but you (another Slack member, someone else's Linear comment, another teammate, a duty), when it asks to change its follow lists, duties or soul, then the teammate changes nothing. It asks you in its newest conversation, with the change ready to accept. test `selfChange.test.ts#changes nothing for someone else and applies once the owner accepts`
- [Mac] [iPhone] Given your own message, when it asks for a change, then the teammate may follow and unfollow items, add or edit its own duties (playbook, trigger, extra instructions) and rewrite its soul. It never changes its autonomy, projects, guardrails, account, model or enabled switch. test `selfChange.test.ts#changes only a duty's name, playbook, trigger and instructions, never its autonomy or switch`
- [Mac] [iPhone] Given any self-change, when it is made, then the conversation shows it with Undo, which restores exactly what was there before. test `selfChange.test.ts#adds a duty paused with its teammate, and rewrites its soul with Undo`
- [Mac] [iPhone] Given a duty the teammate added itself, when it is created, then it is paused if the teammate is paused and it inherits the teammate's autonomy like every duty. test `selfChange.test.ts#adds a duty paused with its teammate, and rewrites its soul with Undo`
- [Mac] [iPhone] Given a run fired by Following, when it acts on feedback, then everything it produces stays in Argus: a report in the teammate's conversation and proposals in the Inbox. It cannot comment on a PR, post or reply in Slack, or create or comment on Linear issues, whatever its autonomy, and **Post report to Slack** is off. test `followedRun.test.ts#holds the run's session at propose, whatever the automation's rung`
- [Mac] [iPhone] Given a followed item past its end date, when the day passes, then it moves to Ended, and the next run's report mentions it. test `followedRun.test.ts#tells the next run which follows ended since the last one`
- [Mac] [iPhone] Given a follow request to the front desk in a Slack thread, when it handles it, then "this thread" is the thread it was tagged in, and a link in the message is followed instead. test `followHandoff.test.ts#takes this thread as the thread it was tagged in, and a link in the message instead` (confirmed by @douwe)
- [Mac] [iPhone] Given a follow request to the front desk, when exactly one teammate already follows something related (the same thread or channel, the same PR, its linked Linear issues or projects, or a channel where its feature terms match), then the front desk hands the request to that teammate, which follows it on its own duty and confirms in the thread under its own name. test `followRouting.test.ts#relates the same thread or channel, the same PR, its linked issues and projects, and feature terms in a channel`, test `followHandoff.test.ts#hands it to the one teammate following related items, which answers in the thread under its own name` (confirmed by @douwe)
- [Mac] [iPhone] Given a follow request naming a teammate by handle, when the front desk handles it, then it goes to that teammate whatever else follows related items. test `followHandoff.test.ts#sends a request naming a teammate there, whatever else follows related items` (confirmed by @douwe)
- [Mac] [iPhone] Given a follow request where no teammate or more than one teammate follows related items, when the front desk handles it, then it posts nothing in the thread. It sends the person who asked a message only they can see, listing the teammates with a signal duty as buttons, the related ones first. test `followHandoff.test.ts#posts nothing in the thread when it can't tell, and shows the asker a pick with related teammates first`, test `followRouting.test.ts#lists only teammates with a signal duty, the related ones first` (confirmed by @douwe)
- [Mac] [iPhone] Given a follow request from your own Slack account, when the front desk hands it on, then the teammate applies it as your own turn. From anyone else it goes to you to accept, as for any request that isn't yours. The front desk only routes: it never follows, creates or changes anything itself. test `followHandoff.test.ts#carries the owner's authority only from the owner's own Slack message`, test `frontDeskTools.test.ts#gives the front desk the routing tool and never a tool that follows or changes anything` (confirmed by @douwe)

## Interactions

Status: confirmed by @douwe in conversation 2026-12-15

- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] Given the Following section, when the user taps Add and pastes a link, then it is followed with the reason "Added by you". A PR gets feature terms and linked issues the same way as when sent to the teammate. test `follows.test.ts#follows a PR with its linked issue, turns its events on and ends in 14 days`
- [Web] Given the Following section, when the user adds a pasted link, then it is followed, and a refused link says why. test `FollowingList.test.tsx#adds a pasted link and shows why one is refused`
- [Mac] [iPhone] [iPad] Given a followed row, when the user picks Open, then a PR or Linear issue opens in Argus, anything else in the browser. test `SignalFollowingTests.swift#opensPullRequestsAndIssuesInArgus`
- [Windows/Linux] [Android] Given a followed row, when the user picks Open, then a PR or Linear issue opens in Argus, anything else in the browser. test `SignalFollowsTest.kt#openGoesInAppForAPullRequestOrLinearIssue`
- [Web] Given a followed PR, when the user picks Open, then the PR screen opens; anything else opens in a browser tab. no coverage: Open is wired in the screen, which has no test
- [Mac] [iPhone] [iPad] Given a followed row, when the user picks Extend, then it offers 1 week, 2 weeks, 1 month and No end, counted from the later of its end and now. test `SignalFollowingTests.swift#extendsFromTheLaterOfItsEndAndNow`
- [Windows/Linux] [Android] Given a followed row, when the user picks Extend, then it offers 1 week, 2 weeks, 1 month and No end. test `SignalFollowsTest.kt#extendOffersAWeekTwoWeeksAMonthAndNoEnd`
- [Web] Given a followed row, when the user picks Extend, then it offers 1 week, 2 weeks, 1 month and No end. test `FollowingList.test.tsx#offers 1 week, 2 weeks, 1 month and No end under Extend`
- [Mac] [iPhone] [iPad] Given a row ending tomorrow, when it shows, then its subtitle says so and Extend leads its menu. test `SignalFollowingTests.swift#saysWhenItEnds`
- [Windows/Linux] [Android] Given a row ending tomorrow, when its menu opens, then Extend is first. test `SignalFollowsTest.kt#endingTomorrowPutsExtendFirst`
- [Web] Given a row ending tomorrow, when its menu opens, then Extend is first. test `FollowingList.test.tsx#leads an item ending tomorrow's menu with Extend`
- [Mac] [iPhone] [iPad] Given followed items, when the section shows, then derived items sit under their parent with "via", ended ones in a dimmed Ended group, unreachable ones with a warning. story `automations/following`
- [Mac] [iPhone] [iPad] Given no followed items, when the section shows, then it says what to send and offers Add. story `automations/following/empty`
- [iPhone] Given a device without control, when the section shows, then it lists the items with no Add or row menu. story `automations/following/monitor`
- [Web] Given a device that may only look, when the section shows, then it lists the items with no Add or menu. test `FollowingList.test.tsx#shows the list only, without Add or a menu, when it may only look`
- [Mac] [iPhone] [iPad] Given a signal trigger, when the user picks Once a day at a set time, then a time shows, starting at 09:00, and the follow events have their own list. story `automations/following/events`
- [Windows/Linux] [Android] Given a daily trigger, when it is saved, then its time is sent and the follow list never is. test `SignalFollowsTest.kt#dailyRunsSendTheirTimeAndNeverTheFollowList`
- [Mac] [iPhone] [iPad] Given unsaved edits in the editor, when a follow is added, extended or stopped, then the edits stay and the event it turned on is switched on. test `SignalFollowingTests.swift#aFollowChangeKeepsUnsavedEditsAndTurnsItsEventOn`
- [Mac] [iPhone] [iPad] Given a self-change line in the conversation, when the user taps Undo, then the change is reverted and the line reads "Undone". story `teammates/chat`
- [Mac] [iPhone] Given a follow line with Catch up, when the user taps it, then the catch-up run starts, the button turns into a link to the run, and the run's report arrives in the conversation like any duty report. test `AssistantChangeSummaryTests.swift#catchUpIsOfferedUntilItsRunStarts`, story `teammates/chat` (confirmed by @douwe)
- [Windows/Linux] [Android] Given a follow line with Catch up, when the user taps it, then the run starts and the button turns into View run, a link to the run. test `AssistantChangeSummaryTest.kt#catchUpIsOfferedUntilItsRunStarts`
- [Web] Given a follow line with Catch up, when the user clicks it, then the run starts and the button turns into View run, a link to the run. test `assistantChange.test.ts#offers Catch up until its run starts, then links to it`
- [Mac] [iPhone] Given a followed row in the Following section, when the user opens its menu, then **Catch up** is there too, for that item and the items derived from it. test `SignalFollowingTests.swift#offersCatchUpOnActiveRows` (confirmed by @douwe)
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given Catch up picked in a row's menu, when its run starts, then the run opens. Ended rows have no Catch up. test `SignalFollowingTests.swift#offersCatchUpOnActiveRows`, test `SignalFollowsTest.kt#catchUpIsOnActiveRowsOnly`, test `FollowingList.test.tsx#offers Catch up on active rows and starts the run` (not yet confirmed)
- [Windows/Linux] [Android] Given a teammate's self-change tool result, when the conversation shows it, then it reads as one line with Undo. test `AssistantChangeSummaryTest.kt#readsATeammatesSelfChangeLine`
- [Web] Given a teammate's self-change tool result, when the conversation shows it, then it reads as one line with Undo. test `assistantChange.test.ts`
- [Mac] [iPhone] Given the pick-a-teammate message, when the person who asked taps a teammate, then the request goes to that teammate, and the message is replaced with "Sent to @handle". With no teammate that has a signal duty, the message says so and links to New Teammate in Argus. The front desk creates nothing itself. test `followHandoff.test.ts#routes the pick to that teammate and replaces the message with Sent to @handle`, test `followHandoff.test.ts#tells the asker no teammate has a signal duty, with a link to New Teammate` (confirmed by @douwe)

## Platform notes

Status: confirmed by @douwe in conversation 2026-12-15

- **Slack reach:** Slack events are fetched natively through Argus's Slack bot, so only in channels it is a member of; a followed channel it isn't in shows Unreachable with "Invite @Argus to #channel". Searching your whole Slack for feature terms happens inside the run through the Slack MCP server, as your account. That's the same split as the Linear signal source: native when connected, MCP as the agent's fallback.
- **Open on Slack (all platforms):** there is no Slack thread pane yet, so Slack threads, channels and Linear projects open in the browser; PRs open the PR detail and Linear issues the issue screen.
- **Source icons:** symbols for what each source brings in, following the integration icon convention, not brand marks.
- **Windows/Linux and Android:** Extend opens a choice dialog instead of a submenu, and Runs reads "Everything new" for "One for everything new" to fit the segment. A monitor-only device can't open the editor (`automations.get` is control-tier), so the read-only list shows only in the gallery.
- **Front desk hand-off (host and Slack only):** the routing, the pick-a-teammate message and the owner's authority all live in the host and Slack, so no client changes. The teammate's follow shows in its conversation as the self-change line every platform already renders, and its Slack conversation is listed under its threads like any other. A handle anywhere in a follow request names the teammate, not only a leading one as for ordinary Slack messages.
- **Windows/Linux Assistant:** Windows/Linux has no Assistant screen yet, so a follow line's Catch up shows there only in teammate conversations.
- **Web:** derived rows have no Extend (they end with their parent); ended rows keep Extend; Runs per hour hides while daily is picked (on every platform); the follow events are grouped as "In its projects" and "Followed in Slack/on GitHub/in Linear".

## Conformance

Status: confirmed by @douwe in conversation 2026-12-15

| Platform      | Status  | Notes                                                                                                          |
| ------------- | ------- | -------------------------------------------------------------------------------------------------------------- |
| Mac           | Matches | Slack and Linear projects open in the browser (see Platform notes); front desk hand-off is host and Slack only |
| iPhone        | Matches | Same as the Mac                                                                                                |
| iPad          | Matches | Follows the Mac in its sidebar                                                                                 |
| Windows/Linux | Matches | Extend is a dialog; "Everything new" label; no Assistant screen, so Catch up only in teammate conversations    |
| Android       | Matches | Same as Windows/Linux                                                                                          |
| Web           | Matches | Derived rows have no Extend; grouped event labels; Open has no test                                            |

## Open questions

- None.

## Implementations

- Mac: `clients/apple/ArgusDesktop/Automations/`
- iPhone/iPad: `clients/apple/ArgusRemote/`
- Windows/Linux: `clients/android/desktop/`
- Android: `clients/android/app/`
- Web: `clients/argus-web/`
