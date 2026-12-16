# Teammates list

`/teammates`: the team page. Who is on the team, what each one is doing right now, what it last said and when it runs next; then the background automations no teammate runs.

**Level:** composite<br>
**Leads:** both<br>
**Used by:** [Automation detail](automation-detail.md)

## Anatomy

Status: confirmed by @douwe in conversation

On the window canvas, never a grey grouped list or form. A readable column, at most 1040pt wide, centred.

1. **Now strip**: one line above the cards, only when it has something to say: "2 working now · 3 new reports · next duty at 9:00". Each part opens what it counts: the working teammate, the inbox or Upcoming.
2. **Teammate cards** in an adaptive grid (at least 300pt each, 1 to 3 columns). Each card on `surface` with a hairline border:
   1. **Identity row**: avatar (48pt) with the working dot on its corner, name, `@handle` under it, and a status chip on the trailing edge: Working (accent, pulsing dot), Paused (muted) or nothing when idle.
   2. **Tagline**: one line, muted. Hidden when empty.
   3. **Last message**: the surface icon (Slack, Linear, handoff, or none for the app), up to two lines of what was last said, and the time on the trailing edge. Markdown becomes plain text: emphasis markers dropped, a link shows its text, a code span its contents.
   4. **Footer** above a hairline: "3 duties · next at 9:00" (or "next Wed at 6:24" on another day; "3 duties · on a trigger", "No duties"), and the unread report dot on the trailing edge.
3. **Background automations** section: a header "Background automations" with its count and Show All on the trailing edge, then up to five compact rows (status dot of the last run, name, trigger summary, next or last run time), soonest next run first.

Toolbar: Upcoming, New Teammate (unchanged).

## States

Status: confirmed by @douwe in conversation

### The list

| State                                     | What shows                                                                                         |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Loading                                   | A spinner centred on the canvas.                                                                   |
| Failed                                    | Empty state "Teammates unavailable" with the error and Try Again.                                  |
| No teammates, no background automations   | Empty state "No teammates yet" with New Teammate and Background Automations.                       |
| No teammates, some background automations | A one-card prompt "Add your first teammate" where the grid would be, then the automations section. |
| Teammates                                 | Now strip (when it has a part), cards, automations section (when there are any).                   |

### A card's last message

| State                          | What shows                                |
| ------------------------------ | ----------------------------------------- |
| Working on a duty              | "Working on <duty name>", accent          |
| Has a conversation             | Its last message, plain text, two lines   |
| No conversation, has a tagline | Nothing (the tagline already shows)       |
| No conversation, no tagline    | "No conversations yet", muted             |
| Last turn failed               | "Couldn't finish: <reason>", warning tone |

### A card's footer

| State                 | What shows                |
| --------------------- | ------------------------- |
| A scheduled duty      | "N duties · next <when>"  |
| Only triggered duties | "N duties · on a trigger" |
| No duties             | "No duties"               |
| Paused                | "N duties · paused"       |
| An unread report      | The accent dot, trailing  |

## Rules

Status: confirmed by @douwe in conversation

- [Mac] [iPad] [Windows/Linux] [Web] Given teammates, when the list shows, then it sits on the window canvas with cards on `surface`, and no grouped-list background shows behind it. story `teammates/list`, story `teammates/list/first`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a conversation where the teammate replied, or a duty report landed, after the first message, when its card shows, then the preview is that last message, not the first. A host from before shows the first message. story `teammates/list`, test `threads.test.ts#keeps the last message, either side, as plain text for the list`, test `recovery.test.ts#orders conversations by their last message, not by when they were opened`, test `TeammatesOverviewTests.swift#lastMessage`, test `TeammatesOverviewTest.kt#lastLineShowsAFailedTurnThenTheConversation`, test `teammatesList.test.ts#shows the last message said, either side, not the first`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a last message with Markdown or an `argus://` link, when its card shows, then the preview is plain text with the link's text only. The host strips it once, so every client gets the same text. test `threads.test.ts#titles a thread in plain text, cleaning one stored before`, test `plainText.test.ts#keeps a link's text only`, test `reportPreview.test.ts#reads a report's first line as plain text`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a teammate running a duty, when the list shows, then its card says which duty and shows the Working chip. story `teammates/list`, test `TeammatesOverviewTests.swift#working`, test `TeammatesOverviewTest.kt#lastLineSaysWhichDutyIsRunning`, test `teammatesList.test.ts#says which duty it is working on, or a duty on older hosts`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given several teammates, when the list shows, then cards are ordered working first, then by last activity, newest first. Clients keep the host's order. test `manager.test.ts#lists working teammates first, naming the duty, then the most recently active`, test `teammates.test.ts#keeps the host's order: working first, then last activity`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given nothing is working, unread or scheduled, when the list shows, then the Now strip is hidden. story `teammates/list/quiet`, test `TeammatesOverviewTests.swift#quiet`, test `TeammatesOverviewTest.kt#nowStripIsEmptyWhenNothingIsWorkingUnreadOrScheduled`, test `teammatesList.test.ts#is empty when nothing is working, unread or scheduled`

## Interactions

Status: confirmed by @douwe in conversation

- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a card, when the user clicks or taps it, then the teammate's conversation opens. no coverage: the gallery doesn't tap, and no client tests navigation from this screen
- [Mac] [iPad] [Windows/Linux] [Web] Given a card, when the user right-clicks it, then the menu offers Open Conversation, Profile, Duties, Memory, and Pause or Resume. no coverage: menus aren't rendered by the gallery
- [iPhone] [Android] Given a card, when the user long-presses it, then the same menu shows. no coverage: menus aren't rendered by the gallery
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given an automation row, when the user opens it, then its Overview opens; Show All opens Background automations. no coverage: the gallery doesn't tap; story `teammates/list` shows the rows, test `TeammatesOverviewTests.swift#background` and test `TeammatesOverviewTest.kt#backgroundRowsRunSoonestFirstAndSkipDuties` their order

## Platform notes

Status: confirmed by @douwe in conversation

- **Windows/Linux:** follows the Mac (grid, hover, right-click), not Android, though it shares Android's screens today.
- **iPhone, Android:** one column of cards at full width, the Now strip as a horizontally scrolling row of chips. The grid makes no sense under 600pt.

## Conformance

Status: confirmed by @douwe in conversation

| Platform      | Status  | Notes                                                                                                             |
| ------------- | ------- | ----------------------------------------------------------------------------------------------------------------- |
| Mac           | Leads   | Built. "<when>" is the shared clock-time wording: "at 9:00" today, "Wed at 6:24" another day.                     |
| iPhone        | Leads   | Built: one column, Now strip as chips, Pause/Resume moved from swipe to the long-press menu. "<when>" as the Mac. |
| iPad          | Matches | Built: the Mac's grid in regular width. "<when>" as the Mac.                                                      |
| Windows/Linux | Matches | Built: the grid, hover and right-click from 600dp wide in the shared screen. "<when>" as the Mac.                 |
| Android       | Matches | Built. "<when>" as the Mac. In light mode the canvas is the theme's `bg`, the same grey the rest of the app uses. |
| Web           | Matches | Built. "<when>" and the background rows' times use the Mac's wording, from client-core.                           |

## Open questions

- Should a card show the teammate's projects (as project icons) in its footer? Owner: @douwe

## Implementations

- Mac: `clients/apple/ArgusDesktop/Teammates/TeammatesScreen.swift`
- iPhone/iPad: `clients/apple/ArgusRemote/Screens/Teammates/TeammatesView.swift`
- Windows/Linux and Android: `clients/android/screens/src/commonMain/kotlin/dev/houwert/argus/app/screens/teammates/TeammatesScreen.kt`
- Web: `clients/argus-web/src/ui/teammates/TeammatesScreen.tsx`
- Host (preview text): `packages/host/src/services/teammate/threads.ts` (kept on each message, reply and duty report from `recovery.ts` and `dutyReports.ts`), `packages/client-core/src/automations/reportPreview.ts`
