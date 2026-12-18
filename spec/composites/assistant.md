# Argus Assistant

`/assistant`: one ongoing chat with an agent that knows Argus. Ask it in plain words and it changes a setting, manages automations, teammates and blueprints, answers from the docs or takes you to a screen. Every device shares the same chat.

**Level:** composite<br>
**Leads:** both<br>
**Uses:** [Reference cards](reference-cards.md), [Tool call card](../components/tool-call-card.md), [Following in signal triggers](signal-following.md)<br>
**Used by:** none yet

## Anatomy

Status: observed

Three ways in, one chat behind them.

1. **Home's ask bar**: a rounded field at the top of Home with the assistant's icon in accent. Placeholder "Ask Argus to change a setting or find something" on the Mac, Windows/Linux and the web, "Ask Argus to change a setting" on the phones. Trailing: the shortcut hint while empty (⌃⌘A on the Mac, Alt+A on Windows/Linux); an open-chat button on the phones while empty; an Ask button once there is text.
2. **The chat's container**:
   - Mac: a floating panel titled "Argus Assistant" that stays above every window, with New Chat and Open in Window in its toolbar; or the full window at `/assistant`, with New Chat in its toolbar.
   - Windows/Linux: the full window at `/assistant`, a header row with the icon, "Argus Assistant" and New Chat.
   - iPhone and iPad: a sheet titled "Argus Assistant" over the current screen, Done leading and New Chat trailing.
   - Android: a full-height bottom sheet with a title bar holding New chat and Done.
   - Web: the full window at `/assistant` (New chat in the toolbar) and the side panel's Assistant tab (a header row with the icon, "Argus Assistant" and New chat).
3. **The transcript**: the user's messages and the assistant's replies, the assistant named "Assistant". Tool calls that changed something show as change cards (below); other tool calls as [tool call cards](../components/tool-call-card.md). Links to agents, sessions, automations, runs and teammates show as pills and [reference cards](reference-cards.md).
4. **Change card**: on the accent-soft surface with an accent border.
   - Header: an icon for what changed (settings, automation, teammate, blueprint), a title ("Settings", "Project Settings", "Your Project Preferences", "Mac App", "Created automation", "Paused teammate", "Edited blueprint", "Followed", …), the automation's, teammate's or blueprint's name muted, and Undo on the trailing edge.
   - One row per value touched: its label, the old value struck through, an arrow, the new value in semibold. Values read as words ("On", "Default", "3 items"), never raw JSON.
   - A follow is one compact line ("Now following #checkout-feedback until 29 Dec") with Catch up and Undo trailing, dropping below the line where it doesn't fit.
5. **The composer**: the same composer every agent chat has (text, attachments, voice).

## States

Status: observed

### The chat

| State               | What shows                                                                                                                                                                                                                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Opening             | A spinner where the transcript goes (Android and Windows/Linux: "Opening the assistant"), until it opens or fails.                                                                                                                                                                         |
| Empty               | A greeting over the empty transcript, the same everywhere: the icon, "Argus Assistant", "Change a setting, ask how something works, or find a screen." and three example asks.                                                                                                             |
| Working             | The transcript's usual working state, as any agent's.                                                                                                                                                                                                                                      |
| Has messages        | The transcript, its change cards and links.                                                                                                                                                                                                                                                |
| Failed to open      | A banner over the empty chat: "Couldn't open the assistant", the reason, and Try again. Never an endless spinner.                                                                                                                                                                          |
| Monitor-only device | No ask bar on Home, and the chat says "Needs control" (web: "This browser can only watch. Pair it with control to talk to the assistant."; elsewhere: "This device can watch but not change settings on this computer."). Mac and Windows/Linux: not applicable, they always have control. |

### A change card

| State                    | What shows                                                                 |
| ------------------------ | -------------------------------------------------------------------------- |
| Undoable                 | Undo on the trailing edge.                                                 |
| Undoing                  | Undo disabled until the computer answers.                                  |
| Undone                   | An "undone" badge (compact line: "Undone"); the new values struck through. |
| Can't be undone          | No Undo: a run, or a change from before the computer last restarted.       |
| Follow, catch-up offered | Catch up beside Undo.                                                      |
| Follow, catch-up started | View run instead of Catch up.                                              |

## Rules

Status: observed

- [Mac] [iPhone] [iPad] [Android] [Web] Given the chat is opened from two devices at once, when both ask the computer, then one agent answers both and they show the same chat. test `session.test.ts#starts one agent when opened twice at once`
- [Mac] [iPhone] [iPad] [Android] [Web] Given a chat with no messages, when it shows, then the greeting says what the assistant is for. story `assistant/empty`
- [Mac] [iPhone] [iPad] [Android] [Web] Given the assistant changed an app setting, when its reply shows, then a change card lists each value with its old and new value. story `assistant/chat`, test `assistantTools.test.ts#changes an app setting and undoes it`, test `AssistantChangeSummaryTests.swift#readsAnOldShapeSettingsResult`, test `AssistantChangeSummaryTest.kt#readsAnOldShapeSettingsResult`, test `assistantChange.test.ts#reads an older host's settings result as an undoable settings update`
- [Mac] [iPhone] [iPad] [Android] [Web] Given a change, when its card shows, then values read as words, never raw JSON. test `AssistantChangeSummaryTests.swift#showsValuesAsWords`, test `AssistantChangeSummaryTest.kt#showsValuesAsWords`, test `assistantChange.test.ts#never shows raw JSON`
- [Mac] [iPhone] [iPad] [Android] [Web] Given a project setting or a personal project preference, when the user asks for it, then the assistant changes it in that project and the card's title names where it lives. test `assistantTools.test.ts#changes a project's config and puts the key back on undo`, test `assistantTools.test.ts#changes a per-project preference and undoes it`, test `assistantChange.test.ts#names keys and scopes as Settings does`
- [Mac] Given a Mac app preference (editor font, tab width, menu-bar item), when the user asks from the Mac, then the assistant changes it through the app. test `assistantTools.test.ts#changes a Mac app preference through the app, and undoes it`
- [iPhone] [iPad] [Android] [Web] Given a Mac app preference, when no Mac app is attached, then the assistant says it needs the Mac app. test `assistantTools.test.ts#says Mac preferences need the Mac app when none is attached`
- [Mac] [iPhone] [iPad] [Android] [Web] Given a secret, an unknown key, a bad value or an unknown project, when the assistant tries to change it, then nothing changes and it is told why. test `assistantTools.test.ts#refuses unknown keys, bad values, secrets and unknown projects`
- [Mac] [iPhone] [iPad] [Android] [Web] Given a how-to question, when the assistant answers, then it searches Argus's docs and answers from them. test `assistantTools.test.ts#finds doc sections`
- [Mac] [iPhone] [iPad] [Android] [Web] Given an automation or teammate change (create, edit, turn on or off, add or take off a job, move to a teammate), when it is made, then a card titled for what happened names it, with Undo. story `assistant/chat`, test `assistantWorkTools.test.ts#edits an automation with a readable card and undoes it`, test `assistantWorkTools.test.ts#creates, edits and switches a teammate, its jobs following and coming back`, test `AssistantChangeSummaryTests.swift#readsAnAutomationChange`, test `AssistantChangeSummaryTest.kt#readsATeammateChange`, test `assistantChange.test.ts#reads an automation change, before-less rows without a before`
- [Mac] [iPhone] [iPad] [Android] [Web] Given the user asks for a run, when the assistant starts it, then its card has no Undo. story `assistant/chat`, test `assistantWorkTools.test.ts#runs an automation without offering undo`, test `AssistantChangeSummaryTests.swift#readsANonUndoableRun`, test `AssistantChangeSummaryTest.kt#aRunCannotBeUndone`, test `assistantChange.test.ts#keeps a run that can't be undone`
- [Mac] [iPhone] [iPad] [Android] [Web] Given a delete or a move, when the assistant is asked, then it asks the user in the chat first and acts only after a yes; the question is a plain tool row, not a change card. test `assistantWorkTools.test.ts#deletes only after the user says yes, and undo restores the same automation`, test `AssistantChangeSummaryTests.swift#confirmationPromptIsNotAChange`, test `AssistantChangeSummaryTest.kt#aConfirmationPromptIsNoChange`, test `assistantChange.test.ts#leaves a confirmation prompt as a normal tool row`
- [Mac] [iPhone] [iPad] [Android] [Web] Given a setting, an edit or turning something on or off, when the user asks, then the assistant does it without asking "are you sure". no coverage: the system prompt says so; no test drives the model
- [Mac] [iPhone] [iPad] [Android] [Web] Given a follow on a signal job, when it is made, then the change shows as a one-line card and the assistant asks whether to look for feedback so far; on a yes it starts a catch-up run and links it. test `assistantUpkeepTools.test.ts#offers Catch up after a follow and starts it on the user's yes, linking the run`, test `assistantWorkTools.test.ts#follows a link on a signal job, lists it, and undo takes it off`, test `AssistantChangeSummaryTests.swift#catchUpIsOfferedUntilItsRunStarts`, test `AssistantChangeSummaryTest.kt#catchUpIsOfferedUntilItsRunStarts`, test `assistantChange.test.ts#offers Catch up until its run starts, then links to it`
- [Mac] [iPhone] [iPad] [Android] [Web] Given an automation's or teammate's memory, when the user asks, then the assistant lists, writes, rewrites or forgets it, each with Undo; a job's memory is its teammate's. test `assistantUpkeepTools.test.ts#saves, rewrites and deletes a teammate's memory, each with undo`, test `assistantUpkeepTools.test.ts#reads a job's memory as its teammate's`
- [Mac] [iPhone] [iPad] [Android] [Web] Given a gallery template, when the user hires it, then the teammate is created off, with its jobs, and Undo deletes it. test `assistantUpkeepTools.test.ts#hires Feedback Watcher from the gallery, off, and undo deletes it with its jobs`
- [Mac] [iPhone] [iPad] [Android] [Web] Given changes someone else asked a teammate to make to itself, when the user says which, then the assistant accepts or declines them as the owner. test `assistantUpkeepTools.test.ts#lists a teammate's pending changes, accepts one as the owner and declines another`
- [Mac] [iPhone] [iPad] [Android] [Web] Given every teammate, automation and blueprint command that changes something, when the assistant is built, then it has a tool for it. test `assistantCoverage.test.ts#has a tool for every teammate, automation and blueprint command that changes something`
- [Mac] [iPhone] [iPad] [Android] [Web] Given the assistant made or started something, when it replies, then it links it as a pill and never moves the user to another screen on its own. story `assistant/chat`
- [Mac] [iPhone] [iPad] [Android] [Web] Given the computer restarted since a change, when its card shows, then it has no Undo. no coverage: no client test renders a card against a host that forgot the change
- [iPhone] [iPad] [Web] Given a device that can only watch, when a change card shows, then Catch up is hidden. no coverage: the gallery renders with control

## Interactions

Status: observed

- [Mac] Given Home, when the user types in the ask bar and presses Return, then the floating panel opens and the question is sent. story `assistant/prompt-bar`
- [iPhone] [iPad] [Android] Given Home, when the user sends from the ask bar, then the sheet opens and the question is sent; with the field empty, its chat button opens the sheet. story `assistant/prompt-bar`
- [Windows/Linux] Given Home, when the user types in the ask bar and presses Enter, then `/assistant` opens and the question is sent. no coverage: the desktop has no gallery that types
- [Web] Given Home, when the user sends from the ask bar, then `/assistant` opens full window with the question sent. no coverage: the web has no gallery and no test of the ask bar
- [Mac] Given Argus is in front, when the user presses ⌃⌘A or picks Help → Argus Assistant, then the floating panel opens on the ongoing chat. no coverage: the gallery doesn't press keys
- [Mac] Given the floating panel, when the user clicks Open in Window, then the chat moves to `/assistant` in the main window and the panel closes. no coverage: the gallery doesn't click
- [Web] Given the side panel, when the user picks its Assistant tab, then the chat shows beside the current screen. no coverage: the web has no gallery
- [Mac] [iPhone] [iPad] [Android] [Web] Given the chat, when the user picks New Chat, then the conversation is left behind and a fresh, empty one starts at once, without asking. no coverage: the gallery doesn't click
- [Mac] [iPhone] [iPad] [Android] [Web] Given a change card with Undo, when the user clicks it, then every value it touched goes back and the card reads undone. test `assistantTools.test.ts#unsets a setting that was unset before on undo`, test `assistantWorkTools.test.ts#deletes a teammate and its jobs after a yes, and undo brings it all back`
- [Mac] [iPhone] [iPad] [Android] [Web] Given a follow's card offering Catch up, when the user clicks it, then a catch-up run starts and the button becomes View run, which opens that run. test `assistantUpkeepTools.test.ts#offers Catch up after a follow and starts it on the user's yes, linking the run`
- [Mac] Given a pill or reference card in the panel, when the user clicks it, then the main window shows that screen and the panel stays; a `/settings/…` link opens that Settings tab. no coverage: the gallery doesn't click
- [iPhone] [iPad] [Android] Given a pill or reference card in the sheet, when the user taps it, then the sheet closes and that screen opens; a `/settings/…` link opens that Settings page. no coverage: the gallery doesn't tap
- [Windows/Linux] [Web] Given a pill in the chat, when the user clicks it, then the main view shows that screen. no coverage: neither the web nor Windows/Linux has a gallery that clicks

### Blueprints

Status: confirmed by @douwe in conversation 2026-12-18

- [Mac] [iPhone] [iPad] [Android] [Web] Given a blueprint to review, when the assistant reads it, then it sees each reference's health (gone, or how many commits it has had since the blueprint last changed) and how the projects made from it went. test `assistantBlueprintTools.test.ts#reads a blueprint with its references' drift and its runs`
- [Mac] [iPhone] [iPad] [Android] [Web] Given a blueprint change (create, edit, rewrite its instructions), when it is made, then a card titled for what happened names the blueprint, with Undo; rewritten instructions read "Rewritten". story `assistant/chat`, test `assistantBlueprintTools.test.ts#edits a blueprint with a card and undo puts it back`, test `AssistantChangeSummaryTests.swift#readsABlueprintChange`, test `AssistantChangeSummaryTest.kt#readsABlueprintChange`, test `assistantChange.test.ts#reads a blueprint change`
- [Mac] [iPhone] [iPad] [Android] [Web] Given "bring the instructions up to date", when the assistant revises them, then Claude re-reads the reference projects, rewrites the instructions to the note and saves them, with Undo. test `assistantBlueprintTools.test.ts#revises instructions from the references and saves them with undo`
- [Mac] [iPhone] [iPad] [Android] [Web] Given a blueprint delete, when the assistant is asked, then it asks first, and Undo restores the same blueprint. test `assistantBlueprintTools.test.ts#deletes only after a yes, and undo restores the same blueprint`
- [Mac] [iPhone] [iPad] [Android] [Web] Given a new project from a blueprint, when the assistant is asked, then it asks first (it creates a folder, maybe a GitHub repository, and starts an agent), starts it and links the blueprint; the card has no Undo. test `assistantBlueprintTools.test.ts#starts a project from a blueprint only after a yes, without undo`

### Decided

Status: confirmed by @douwe in conversation 2026-12-16

- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given the chat fails to open, when the Assistant shows, then a banner says why with **Try again**, never an endless spinner. story `assistant/failed`, test `AssistantOpenTests.swift#failedOpenSaysWhy`, test `AssistantOpenTest.kt#aFailedOpenKeepsWhyAndTryAgainClearsIt`
- [iPhone] [iPad] [Android] [Web] Given a device that may only look, when Home or the Assistant shows, then there is no ask bar and the Assistant says "Needs control". story `assistant/needs-control`, story `home/watch-only`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given an empty chat, when it shows, then it has the Mac's greeting: the title and the example asks. story `assistant/empty`, test `AssistantChat.test.tsx#greets an empty chat with the Mac's title and example asks`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given "take me to a screen", when the Assistant navigates, then only the device the request came from moves. test `session.test.ts#sends navigation to the device that last asked, with its kind`, test `gateway.test.ts#moves only the device that asked the assistant`, test `assistantTools.test.ts#tells only the device that asked where to go`
- [Windows/Linux] Given the app has focus, when the user presses Alt+A, then the Assistant opens, as `spec/shortcuts.md` gives the key. no coverage: `pnpm lint` checks the key against `spec/shortcuts.md`; nothing presses it
- [Web] Given the app has focus, when the user presses Alt+A, then the Assistant opens, as `spec/shortcuts.md` gives the key. test `useKeyboardShortcuts.test.tsx#opens the assistant on Alt+A`, test `useKeyboardShortcuts.test.tsx#leaves a Mac's Alt+A in a field to type å`
- [Windows/Linux] Given Argus for Windows/Linux, when Home shows, then it has the ask bar and `/assistant` opens the Assistant like the Mac's. story `assistant/empty` (its chat, shared with Android), test `AssistantOpenTest.kt#opensAskedAtOnceShareOneRequest`, test `AssistantOpenTest.kt#navigationComesBackOnlyToThisKindOfClient`

## Platform notes

Status: observed

- **Mac:** a floating panel rather than a sheet, so it can talk you through any window while you follow along; `/assistant` also gives it the full window.
- **Mac:** only the Mac can change Mac app preferences; the assistant tells other clients it needs the Mac app.
- **Windows/Linux:** no floating panel yet; the Assistant takes the main window at `/assistant`, as on the web, and Back returns to where you were. Mac app preferences stay Mac-only: the assistant says they need the Mac app.
- **iPhone, iPad, Android:** a sheet over the current screen; the phones have no room for a panel beside it.
- **Web:** the side panel's Assistant tab stands in for the Mac's floating panel, since a browser tab can't float a window.
- **iPad:** keeps the sheet for now (confirmed by @douwe), to be revisited with the iPad sidebar work.

## Conformance

Status: observed

| Platform      | Status  | Notes                                                                                                                   |
| ------------- | ------- | ----------------------------------------------------------------------------------------------------------------------- |
| Mac           | Leads   | Built. A failed open says why with Try again.                                                                           |
| iPhone        | Leads   | Built. A watch-only device gets no ask bar and a "Needs control" sheet.                                                 |
| iPad          | Matches | The iPhone's sheet, also in regular width.                                                                              |
| Windows/Linux | Matches | Home's ask bar, Alt+A and Help → Argus Assistant open `/assistant` full window; no floating panel (see Platform notes). |
| Android       | Matches | The bottom sheet, its spinner labelled "Opening the assistant".                                                         |
| Web           | Matches | `/assistant` full window and the side panel's Assistant tab; Alt+A opens it.                                            |

## Open questions

- None.

## Implementations

- Mac: `clients/apple/ArgusDesktop/Assistant/AssistantWindow.swift`, `clients/apple/ArgusDesktop/Assistant/AssistantChat.swift`, `clients/apple/ArgusDesktop/Assistant/AssistantPromptBar.swift`, `clients/apple/ArgusDesktop/Assistant/DesktopModel+Assistant.swift`, `clients/apple/ArgusDesktop/Settings/AppPreferences+Assistant.swift`
- iPhone/iPad: `clients/apple/ArgusUI/Sources/ArgusUI/Views/Assistant/PhoneAssistantSheet.swift`, `clients/apple/ArgusUI/Sources/ArgusUI/Views/Assistant/AssistantAskBar.swift`, `clients/apple/ArgusRemote/Screens/ProjectsView.swift`, `clients/apple/ArgusRemote/App/NotificationRouter.swift`
- Mac and iPhone (shared): `clients/apple/ArgusUI/Sources/ArgusUI/Views/Assistant/AssistantChatStates.swift`, `clients/apple/ArgusUI/Sources/ArgusUI/Views/Assistant/AssistantChangeCard.swift`, `clients/apple/ArgusCore/Sources/ArgusCore/Assistant/AssistantChangeSummary.swift`, `clients/apple/ArgusCore/Sources/ArgusCore/Stores/HostStore+Assistant.swift`
- Windows/Linux: `clients/android/desktop/src/main/kotlin/dev/houwert/argus/desktop/assistant/DesktopAssistant.kt`, `clients/android/desktop/src/main/kotlin/dev/houwert/argus/desktop/shell/DesktopHome.kt`, `clients/android/desktop/src/main/kotlin/dev/houwert/argus/desktop/DesktopModel.kt`, `clients/android/screens/src/commonMain/kotlin/dev/houwert/argus/app/screens/assistant/AssistantChat.kt` (shared with Android)
- Android: `clients/android/screens/src/commonMain/kotlin/dev/houwert/argus/app/screens/assistant/AssistantSheet.kt`, `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/assistant/AssistantChatStates.kt`, `clients/android/screens/src/commonMain/kotlin/dev/houwert/argus/app/screens/home/HomeScreen.kt`, `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/transcript/AssistantChangeCard.kt`, `clients/android/core/src/main/kotlin/dev/houwert/argus/core/assistant/AssistantChangeSummary.kt`
- Web: `clients/argus-web/src/ui/assistant/AssistantChat.tsx`, `clients/argus-web/src/ui/assistant/AssistantChange.tsx`, `clients/argus-web/src/ui/ProjectViews.tsx`, `clients/argus-web/src/ui/shell/WebSidePanel.tsx`, `packages/peacock/src/components/AssistantChangeCard/AssistantChangeCard.tsx`
- Host: `packages/host/src/services/assistant/session.ts`, `packages/host/src/services/assistant/prompt.ts`, `packages/host/src/services/assistant/undo.ts`, `packages/host/src/services/assistant/confirm.ts`, `packages/host/src/services/mcp/assistantTools.ts`, `packages/host/src/services/mcp/assistantWorkTools.ts`, `packages/host/src/services/mcp/assistantBlueprintTools.ts`, `packages/host/src/services/assistant/blueprints.ts`
