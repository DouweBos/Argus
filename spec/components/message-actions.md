# Message actions

What you can do with one message in a transcript: reply to it, copy it, edit it and fork the chat from it. The desktop offers them in the message's right-click menu, a phone in its long-press menu.

**Level:** component<br>
**Leads:** both<br>
**Used by:** [Transcript time](../composites/transcript-time.md)

## Anatomy

Status: confirmed by @douwe in conversation on 2026-12-14

1. **Message actions**, in this order, each with its icon:
   - **Reply** — quotes the message in the composer.
   - **Copy Message** — copies the message's own words, blocks a blank line apart, without the linked-projects preamble.
   - **Edit Message** — opens the edit sheet: the chat rewinds to the message and the edit is sent in its place.
   - **Fork from Here** — opens the fork sheet: a new agent with the chat up to the message, in a new session or this one.
2. **Text items** (desktop): after a separator, the link's items when the pointer is on a link (Open, Open in Argus, Open In, Reveal in Finder, Copy Path; Open Link, Copy Link), then the text's own items (Copy for the selection, Look Up, Services and the rest the system adds).

There is no bar of buttons on hover. A code block keeps its own copy button, which shows while the pointer is on the block.

## States

Status: confirmed by @douwe in conversation on 2026-12-14

| State                                        | Message actions                         |
| -------------------------------------------- | --------------------------------------- |
| Your message, live chat you control          | Reply, Copy Message, Edit Message, Fork |
| Agent's message, live chat                   | Reply, Copy Message, Fork from Here     |
| Live chat on a runner that can't fork        | Reply, Copy Message                     |
| Saved chat (a stopped agent)                 | Copy Message                            |
| Message with no text shown (tool calls only) | None: no menu of its own                |
| Divider, thread anchor, Slack post           | None: their own controls                |

## Rules

Status: confirmed by @douwe in conversation on 2026-12-14

- [Mac] [Windows/Linux] [Web] Given your message in a live chat, when its menu opens, then it lists Reply, Copy Message, Edit Message and Fork from Here, in that order. test `TranscriptMessageMenuTests.swift#yourMessageInALiveChat`, test `TranscriptLogicTest.kt#theDesktopMenuLeadsWithReplyAndNamesTheMessage`, test `messageContextMenu.test.tsx#offers reply, copy, edit and fork on your message in a live chat`
- [Mac] [Web] Given the agent's message in a live chat, when its menu opens, then it has no Edit Message. test `TranscriptMessageMenuTests.swift#theAgentsMessageHasNoEdit`, test `messageContextMenu.test.tsx#leaves edit off the agent's message`
- [Mac] [Android] [Web] Given a saved chat, when a message's menu opens, then it only copies. test `TranscriptMessageMenuTests.swift#aSavedChatOnlyCopies`, test `TranscriptLogicTest.kt#copyForTextEditForYourOwnForkForBothWhileLive`, test `messageContextMenu.test.tsx#only copies in a saved chat`
- [Mac] Given a message with no text shown, when it is right-clicked, then it has no message actions. test `TranscriptMessageMenuTests.swift#aMessageWithNothingShownHasNoMenu`
- [Mac] [Windows/Linux] [Web] Given a message, when the pointer rests on it, then no bar of buttons appears over it. test `messageContextMenu.test.tsx#shows no hover buttons on the message`, no coverage: the Mac and Windows/Linux galleries render without a pointer to hover with
- Copy, edit and fork send the same `message_action` telemetry they always did; where the action was picked from isn't recorded.

## Interactions

Status: confirmed by @douwe in conversation on 2026-12-14

- [Mac] Given a message's text, when the user right-clicks it, then the menu leads with the message's actions and, after a separator, the text's own items. test `TranscriptCopyTests.swift#rightClickLeadsWithTheMessageActions`
- [Mac] [Web] Given text selected inside a message, when the user right-clicks it, then the menu still offers copying the selection, after the message's actions. test `TranscriptCopyTests.swift#rightClickLeadsWithTheMessageActions`, test `messageContextMenu.test.tsx#adds copying the selected text after the message's actions`
- [Web] Given a menu item, when the user picks it, then its action runs and the menu closes. test `messageContextMenu.test.tsx#runs the action picked from the menu`
- [Windows/Linux] Given a message's text, when the user right-clicks it, then its actions open in a menu at the pointer. no coverage: the desktop gallery renders without a pointer to click with
- [iPhone] [iPad] [Android] Given a message's text, when the user long-presses it, then its actions open: a menu on the iPhone and iPad, a sheet on Android. no coverage: the long-press menu has no story or test yet
- [iPhone] [Android] Given VoiceOver or TalkBack, when a message is focused, then its actions are offered as named actions, since a long press is out of their reach. no coverage: accessibility actions aren't tested yet

## Platform notes

Status: confirmed by @douwe in conversation on 2026-12-14

- **Mac, Windows/Linux, web:** a right-click menu rather than a hover bar, which got in the way of reading and selecting. The items say "Copy Message" and "Edit Message" because the same menu also holds Copy for the selected text.
- **iPhone, iPad, Android:** a long press, since a phone has no pointer; the items say "Copy" and "Edit", as nothing else in the menu copies.
- **Windows/Linux:** transcript text isn't selectable, so the menu has no text items.
- **Web:** the browser's own menu shows when there's nothing of Argus's to offer (a saved chat's empty message, a guest without a menu).

## Conformance

Status: observed

| Platform      | Status  | Notes                                                            |
| ------------- | ------- | ---------------------------------------------------------------- |
| Mac           | Leads   |                                                                  |
| iPhone        | Leads   |                                                                  |
| iPad          | Matches | The iPhone's menu; a right-click with a pointer opens it too.    |
| Windows/Linux | Matches | No text items; see the platform notes.                           |
| Android       | Drift   | The sheet lists Copy before Reply; the iPhone lists Reply first. |
| Web           | Matches | Link items are Open Link and Copy Link only.                     |

## Open questions

- Should Android's sheet put Reply first, as the iPhone's menu does? Owner: @douwe

## Implementations

- Mac: `clients/apple/ArgusDesktop/Shell/Transcript/TranscriptMessageActions.swift`, `TranscriptTextView.swift` (text menu), `TranscriptTable.swift` (row menu)
- iPhone/iPad: `clients/apple/ArgusUI/Sources/ArgusUI/Views/MessageMenu.swift`
- Windows/Linux: `clients/android/ui/src/desktopMain/kotlin/dev/houwert/argus/ui/transcript/MessageMenuArea.desktop.kt`
- Android: `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/transcript/MessageMenu.kt`, `clients/android/ui/src/androidMain/kotlin/dev/houwert/argus/ui/transcript/MessageMenuArea.kt`
- Web: `clients/argus-web/src/ui/transcript/messageContextMenu.tsx`, `TranscriptMessage.tsx`; Peacock `messageMenuItems`, `ContextMenu`
