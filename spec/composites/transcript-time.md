# Transcript time

When each message in a transcript was sent, and which day it belongs to. Appears in every transcript: coding agents, orchestrators, teammates and the Assistant.

**Level:** composite<br>
**Leads:** both<br>
**Uses:** day divider, message time, [Message actions](../components/message-actions.md)<br>
**Used by:** [Reference cards](reference-cards.md)

## Anatomy

Status: confirmed by @douwe in conversation on 2026-12-14 (sender names only with a third party: 2026-12-14)

1. **Day divider**: a hairline across the transcript column with a label in the middle, the same divider an automation's "Nightly disk sweep finished" marker uses. It goes before the first message of each calendar day in the user's time zone.
2. **Message time**: the time a message was sent (`10:44 PM`, or `22:44` with the system's 24-hour clock), in the caption style and tertiary colour.
   - Mac, Windows/Linux and web: on the first message of each run, as a header line above the message: the sender, then the time. A run is the messages from one sender with less than 5 minutes between them, and a day divider always ends one.
   - The sender (`You`, or the agent's, teammate's or guest's name) shows only in a transcript that someone other than the engineer and its agent has written in: a huddle guest, a Slack or Linear reply, another agent through MCP. In a plain chat between the engineer and the agent the header line is the time alone, since the bubble side already tells who wrote it.
   - iPhone and Android: under each message bubble (today's behaviour).

## States

Status: confirmed by @douwe in conversation on 2026-12-14

| State                               | What shows                                                                                                                                                                                             |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Sent today                          | Day divider labelled "Today".                                                                                                                                                                          |
| Sent yesterday                      | "Yesterday".                                                                                                                                                                                           |
| Sent earlier this year              | Weekday, month and day: "Saturday, December 5".                                                                                                                                                        |
| Sent in an earlier year             | The year too: "Wednesday, October 22, 2025".                                                                                                                                                           |
| Continuation within a run (desktop) | No header line; hovering the message shows its time in the leading gutter, as Slack does. Its actions are in its right-click menu ([Message actions](../components/message-actions.md)), not on hover. |
| Message still sending               | "Sending" where the time goes, then the time once the computer has it (today's behaviour on phones).                                                                                                   |
| Message with no timestamp           | No time and no header line; it joins the run before it. It never starts a new day.                                                                                                                     |
| Streaming reply                     | The header line shows the moment the reply starts, with its start time.                                                                                                                                |
| Third party joins (desktop)         | Once any message from another author is in the transcript, every header line names its sender.                                                                                                         |
| Transcript open across midnight     | "Today" turns into "Yesterday" and a new "Today" divider appears before the next message, without a reload.                                                                                            |

## Rules

Status: confirmed by @douwe in conversation on 2026-12-14

- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given messages sent on two days, when the transcript shows, then a day divider stands before the first message of each day. story `transcript/days`, test `TranscriptTimeTests.swift#dividerPerDay`, test `TranscriptTimeTest.kt#dividerBeforeTheFirstMessageOfEachDayOnly`, test `transcriptTime.test.ts#puts a divider before the first message of each day only`, test `TranscriptTime.test.tsx#puts a day divider before the first message of each day`
- [Mac] [Windows/Linux] [Web] Given an agent's reply 3 minutes after the one before it, when the transcript shows, then it has no header line of its own. story `transcript/days`, test `TranscriptTimeTests.swift#continuesRun`, test `TranscriptTimeTest.kt#replyThreeMinutesLaterHasNoHeader`, test `transcriptTime.test.ts#continues a run for a reply 3 minutes after the one before it`
- [Mac] [Windows/Linux] [Web] Given a reply more than 5 minutes after the one before it, when the transcript shows, then it starts a new run with its own header line. story `transcript/days`, test `TranscriptTimeTests.swift#newRunAfterGap`, test `TranscriptTimeTest.kt#replyFiveMinutesOrMoreLaterStartsARun`, test `transcriptTime.test.ts#starts a run for a reply 5 minutes or more after the one before it`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a message from last year, when its day divider shows, then the label includes the year. story `transcript/days`, test `TranscriptTimeTests.swift#labels`, test `TranscriptTimeTest.kt#labels`, test `transcriptTime.test.ts#names today, yesterday, this year's and last year's days`
- Tool activity and work logs between messages never start a run, end one or get a time of their own; their tooltips stay as they are.
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given an open transcript, when local midnight passes, then "Today" turns into "Yesterday" without a reload. test `TranscriptTimeTests.swift#rollover`, test `TranscriptTimeTest.kt#labelRollsOverAtMidnight`, test `TranscriptTime.test.tsx#turns Today into Yesterday at midnight without a reload`
- Day dividers and times follow the system's locale, 12- or 24-hour clock and time zone.
- [Mac] [Windows/Linux] [Web] Given a transcript with only the engineer and the agent, when a run starts, then its header line shows the time without a name. test `TranscriptTimeTests.swift#namesHidden`, test `TranscriptTimeTest.kt#namesHiddenWithOnlyEngineerAndAgent`, test `TranscriptTime.test.tsx#heads each run with its time alone between you and the agent`, story `transcript/days`
- [Mac] [Windows/Linux] [Web] Given a transcript with a message from a huddle guest or another agent, when a run starts, then its header line names the sender. test `TranscriptTimeTests.swift#namesShown`, test `TranscriptTimeTest.kt#namesShownOnceAGuestOrAgentWrites`, test `TranscriptTime.test.tsx#names each run's sender once a guest has written`, story `transcript/days-guest`
- [Mac] [Windows/Linux] [Web] Given a transcript whose only other author is Argus itself (a blueprint's, automation's, triage's or conflict fix's prompt), when a run starts, then its header line shows the time without a name; the prompt's badge already says where it came from. test `TranscriptTimeTests.swift#argusAuthorsHidden`, test `TranscriptTimeTest.kt#namesHiddenForArgusOwnPrompts`, test `transcriptTime.test.ts#hides names with only the engineer and the agent`
- A message another agent sends through MCP carries that agent's name as its author.
- A teammate's thread anchors and Slack replies draw their own author and time, so like other divider rows they can take a day divider but never a header line or a run.

## Interactions

Status: confirmed by @douwe in conversation on 2026-12-14 (sticky label only while scrolling: 2026-12-15)

- [Mac] [Windows/Linux] [Web] Given a message that continues a run, when the user hovers it, then its time shows in the leading gutter. no coverage: galleries render without a pointer to hover with
- [Mac] [Windows/Linux] [Web] Given a message time, when the user hovers it, then a tooltip gives the full date and time. test `TranscriptTimeTests.swift#times`, test `TranscriptTimeTest.kt#timesFollowTheClock`, test `transcriptTime.test.ts#formats a message's time and its tooltip`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a day divider above the top of the transcript, when the user scrolls, then its label sticks to the top of the transcript until the next day's divider pushes it away, as Slack's does. story `transcript/days-sticky`, story `transcript/days`, test `TranscriptTimeTests.swift#sticky`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given the sticky day label, when the user stops scrolling for two seconds, then it fades out and only the inline dividers between messages show; it fades back in on the next scroll. The transcript moving on its own (following a reply, jumping to the bottom) never shows it. test `TranscriptTime.test.tsx#shows the pinned day label only while the user scrolls`

## Platform notes

Status: confirmed by @douwe in conversation on 2026-12-14

- **iPhone, Android:** the time stays under each bubble rather than in a header line, because a phone's bubbles carry no sender line and runs would only save one caption line.

## Conformance

Status: observed

| Platform      | Status  | Notes                                                  |
| ------------- | ------- | ------------------------------------------------------ |
| Mac           | Matches |                                                        |
| iPhone        | Matches |                                                        |
| iPad          | Matches | Same transcript as the iPhone: time under each bubble. |
| Windows/Linux | Matches |                                                        |
| Android       | Matches |                                                        |
| Web           | Matches |                                                        |

## Open questions

- A message another agent sends through MCP is a system-role card whose badge already names that agent (`source.parent_label`), not a user message with an `author`; clients count a `send_agent_message` card with a known sender as a third party. Should the host also set `author` on it, and should a parent's `spawn_agent` prompt count as a third party too?

## Implementations

- Mac: `clients/apple/ArgusDesktop/Shell/Transcript/TranscriptRows.swift`
- iPhone/iPad: `clients/apple/ArgusUI/Sources/ArgusUI/Views/TranscriptMessageView.swift`
- Android: `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/transcript/TranscriptMessageView.kt`
- Web: `clients/argus-web/src/ui/transcript/TranscriptMessage.tsx`, `DayRows.tsx`; Peacock `DayDivider`, `MessageTime`
- Grouping and labels: `clients/apple/ArgusCore/Sources/ArgusCore/Transcript/TranscriptTime.swift`, `clients/android/core/src/main/kotlin/dev/houwert/argus/core/transcript/TranscriptTime.kt`, `packages/client-core/src/transcript/transcriptTime.ts`
- Mac table: `clients/apple/ArgusDesktop/Shell/Transcript/TranscriptTimeDecor.swift`; iPhone/iPad days: `clients/apple/ArgusUI/Sources/ArgusUI/Views/TranscriptDays.swift`
