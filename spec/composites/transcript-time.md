# Transcript time

When each message in a transcript was sent, and which day it belongs to. Appears in every transcript: coding agents, orchestrators, teammates and the Assistant.

**Level:** composite<br>
**Leads:** both<br>
**Uses:** day divider, message time<br>
**Used by:** [Reference cards](reference-cards.md)

## Anatomy

Status: confirmed by @douwe in conversation on 2026-12-14

1. **Day divider**: a hairline across the transcript column with a label in the middle, the same divider an automation's "Nightly disk sweep finished" marker uses. It goes before the first message of each calendar day in the user's time zone.
2. **Message time**: the time a message was sent (`10:44 PM`, or `22:44` with the system's 24-hour clock), in the caption style and tertiary colour.
   - Mac, Windows/Linux and web: on the first message of each run, as a header line above the message: the sender (`You`, or the agent's or teammate's name), then the time. A run is the messages from one sender with less than 5 minutes between them, and a day divider always ends one.
   - iPhone and Android: under each message bubble (today's behaviour).

## States

Status: confirmed by @douwe in conversation on 2026-12-14

| State                               | What shows                                                                                                  |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Sent today                          | Day divider labelled "Today".                                                                               |
| Sent yesterday                      | "Yesterday".                                                                                                |
| Sent earlier this year              | Weekday, month and day: "Saturday, December 5".                                                             |
| Sent in an earlier year             | The year too: "Thursday, October 22, 2025".                                                                 |
| Continuation within a run (desktop) | No header line; hovering the message shows its time in the leading gutter, as Slack does.                   |
| Message still sending               | "Sending" where the time goes, then the time once the computer has it (today's behaviour on phones).        |
| Message with no timestamp           | No time and no header line; it joins the run before it. It never starts a new day.                          |
| Streaming reply                     | The header line shows the moment the reply starts, with its start time.                                     |
| Transcript open across midnight     | "Today" turns into "Yesterday" and a new "Today" divider appears before the next message, without a reload. |

## Rules

Status: confirmed by @douwe in conversation on 2026-12-14

- [Mac] [iPhone] Given messages sent on two days, when the transcript shows, then a day divider stands before the first message of each day. no coverage: not built yet
- [Mac] Given an agent's reply 3 minutes after the one before it, when the transcript shows, then it has no header line of its own. no coverage: not built yet
- [Mac] Given a reply more than 5 minutes after the one before it, when the transcript shows, then it starts a new run with its own header line. no coverage: not built yet
- [Mac] [iPhone] Given a message from last year, when its day divider shows, then the label includes the year. no coverage: not built yet
- Tool activity and work logs between messages never start a run, end one or get a time of their own; their tooltips stay as they are.
- Day dividers and times follow the system's locale, 12- or 24-hour clock and time zone.

## Interactions

Status: confirmed by @douwe in conversation on 2026-12-14

- [Mac] Given a message that continues a run, when the user hovers it, then its time shows in the leading gutter. no coverage: not built yet
- [Mac] Given a message time, when the user hovers it, then a tooltip gives the full date and time. no coverage: not built yet
- [Mac] [iPhone] Given a day divider, when the user scrolls past it, then its label sticks to the top of the transcript until the next day's divider pushes it away, as Slack's does. no coverage: not built yet

## Platform notes

Status: confirmed by @douwe in conversation on 2026-12-14

- **iPhone, Android:** the time stays under each bubble rather than in a header line, because a phone's bubbles carry no sender line and runs would only save one caption line.

## Conformance

Status: observed

| Platform      | Status     | Notes                                                     |
| ------------- | ---------- | --------------------------------------------------------- |
| Mac           | Missing    | No day dividers; a message's time is only in its tooltip. |
| iPhone        | Drift      | Time under each bubble, but no day dividers.              |
| iPad          | Unverified |                                                           |
| Windows/Linux | Unverified |                                                           |
| Android       | Drift      | Time under each bubble, but no day dividers.              |
| Web           | Unverified |                                                           |

## Open questions

None.

## Implementations

- Mac: `clients/apple/ArgusDesktop/Shell/Transcript/TranscriptRows.swift`
- iPhone/iPad: `clients/apple/ArgusUI/Sources/ArgusUI/Views/TranscriptMessageView.swift`
- Android: `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/transcript/TranscriptMessageView.kt`
- Web: `clients/argus-web/src/ui/transcript/TranscriptMessage.tsx`
