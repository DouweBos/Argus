# Teammate mentions

Typing a teammate's `@handle` in any Argus chat brings that teammate in. In a session, in another teammate's conversation or in the Assistant, the agent asks the teammate and uses its answer in its own reply. In the front desk's conversation, a message that starts with `@handle` goes straight to that teammate, as it does in Slack, and the front desk notes where it went.

**Level:** composite<br>
**Leads:** both<br>
**Uses:** [Mention picker](../components/mention-picker.md), [Tool call card](../components/tool-call-card.md)<br>
**Used by:** none

## Anatomy

Status: confirmed by @8bit-echo in conversation, 2026-12-18

1. **Teammates section in the [mention picker](../components/mention-picker.md).** It sits above Files and is headed "Teammates". Each row shows the teammate's avatar in its color, its name, and `@handle` as the muted hint. A paused teammate's hint reads `@handle · Paused`.
2. **Placeholder.** "Ask anything, @ for files and teammates, / for commands".
3. **Teammate pill in your sent message.** In your own message, a known `@handle` shows as a pill with the teammate's avatar and name instead of a file link.
4. **The hand-off in the transcript.** When the agent asks a teammate, the call shows as a [tool call card](../components/tool-call-card.md) titled "Asked @handle". It opens to the question and the answer. The teammate's own conversation shows the question as a hand-off, as hand-offs between teammates do today.
5. **On the front desk only:** routing. A message that starts with a known `@handle` leaves the front desk and opens in that teammate's conversation. The front desk's conversation keeps your message, followed by a "Sent to @handle" line that links to the teammate's conversation.

## States

Status: confirmed by @8bit-echo in conversation, 2026-12-18

### What `@handle` does, by chat

| Chat                          | `@handle` anywhere in the message                                                                                                                                                     | Message starts with `@handle`                                                                                                                                                                      |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A session agent (yours)       | The agent asks the teammate with `ask_teammate` and answers using its reply                                                                                                           | Same                                                                                                                                                                                               |
| A teammate's conversation     | That teammate asks the named one with `ask_teammate`, as it already can                                                                                                               | Same                                                                                                                                                                                               |
| The front desk's conversation | The front desk asks the named teammate with `ask_teammate`                                                                                                                            | The message goes to the named teammate's newest conversation and the app opens it. The front desk's conversation keeps your message and a "Sent to @handle" line; the front desk doesn't answer it |
| The Assistant                 | The Assistant asks the teammate with `ask_teammate` and answers using its reply. The mention also tells it which teammate you mean when you ask it to change that teammate's settings | Same                                                                                                                                                                                               |
| An automation run             | Not applicable: no one types into it                                                                                                                                                  | Not applicable                                                                                                                                                                                     |

### Picker

| State                                   | What shows                                                                                                                                                           |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Teammates on, query matches teammates   | "Teammates" with up to four matches, ranked like files (exact, then prefix, then contains) against handle and name. Then "Files" as today, filling up to twelve rows |
| Teammates on, no teammate matches       | Files only, as today                                                                                                                                                 |
| Browsing (`/`, `~` or `.` in the query) | Files only: a path is never a teammate                                                                                                                               |
| Teammates turned off in Settings        | Files only. The placeholder stays "@ for files"                                                                                                                      |
| No teammates yet                        | Files only. The placeholder stays "@ for files"                                                                                                                      |
| The teammate list hasn't loaded         | Files only, until it loads                                                                                                                                           |

### A hand-off

| State                                  | What shows                                                                                                                     |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Asking                                 | "Asking @handle…" with a spinner, as a running tool call                                                                       |
| Answered                               | "Asked @handle", which opens to the question and the answer. The agent's reply uses the answer                                 |
| Refused: teammates turned off          | The card shows the refusal, and the agent says it couldn't ask                                                                 |
| Refused: daily automation budget spent | Same, with the budget refusal                                                                                                  |
| Refused: loop or depth limit           | Same                                                                                                                           |
| No answer within 15 minutes            | The card shows the timeout, and the agent goes on without the answer                                                           |
| Unknown handle                         | Nothing is asked. The host's note says no teammate is called that, and the agent passes on the closest handle, if there is one |

## Rules

Status: confirmed by @8bit-echo in conversation, 2026-12-18

### Telling a teammate from a file

A typed `@token` means a teammate when all of these hold, and a file otherwise:

- teammates are on in Settings;
- the token is exactly a teammate's handle (lowercase letters, digits and `-`);
- it has no `/` and no `.`, so `@reviewer.md`, `@./reviewer` and `@docs/reviewer` are always files.

Picking from the picker removes any doubt. Picking a teammate inserts `@handle `. Picking a file whose path would read as a handle (a top-level `reviewer` with no extension, when `@reviewer` is a teammate) inserts `@./reviewer ` instead, so it stays a file.

- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a teammate `@reviewer` and a top-level file `reviewer`, when the file is picked, then `@./reviewer ` is inserted. no coverage: not built yet; planned as a MentionPicker test on each platform
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a query with `/`, `~` or `.`, when the picker lists, then no teammates show. no coverage: not built yet; planned as a MentionPicker test on each platform
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given teammates are on and a query matches a handle or name, when the picker lists, then up to four teammates show under "Teammates", above Files. no coverage: not built yet; planned as a picker gallery story, composer/mention-picker/teammates
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a session in one project and a teammate whose scope is other projects, when the picker lists, then that teammate is listed too: a hand-off is a question, not work in the project. no coverage: not built yet; planned as a MentionPicker test on each platform

### What the agent is told

- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a message to a session agent with a known `@handle`, when the host sends the turn, then it adds a note naming each mentioned teammate (name and tagline). The note says the mention is a teammate, not a file, and to use `ask_teammate`. no coverage: not built yet; planned as a host test
- The note is per turn, from the teammates as they are when you send. A teammate added, renamed or removed mid-session is right on the next turn, and nothing changes in the agent's system prompt.
- An `@token` shaped like a handle that matches no teammate and no file in the session gets a note too: no teammate is called that, and here is the closest handle, if there is one.
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given teammates are off, when a message has `@handle`, then the host adds no note and the text reaches the agent as typed. no coverage: not built yet; planned as a host test

### Asking

- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given the Assistant, when it calls `ask_teammate`, then the teammate is asked and its answer comes back as the result, as for a session agent. no coverage: not built yet; planned in `teammateTools` tests
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a session agent of yours, when it calls `ask_teammate`, then the teammate is asked and its answer comes back as the result. Today the call is refused as "only available to teammates". no coverage: not built yet; planned in `teammateTools` tests
- A hand-off from a session agent or the Assistant starts a new chain of hand-offs. The existing limits still apply: three deep, never back to a teammate already in the chain, and nothing once the day's automation budget is spent.
- The teammate works at its own autonomy for that project. Who asked never raises it.
- The teammate doesn't see your session. The agent's question has to say everything it needs, which the tool's description already asks for.
- Repeated mentions of the same teammate from the same session continue one conversation with it, as teammate hand-offs do today.
- Paused teammates can be asked, as in Slack. Pausing stops duties, not conversations.
- An automation run that comes from something you follow stays unable to ask, as today.

### The front desk

- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given the front desk's conversation, when a message starts with a known `@handle`, then it goes to that teammate's newest conversation, the front desk's conversation shows your message and a "Sent to @handle" line, and the app opens that teammate's page with one navigation. no coverage: not built yet; planned as a host test of the routing plus a gallery story
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given the front desk's conversation, when a message starts with an `@handle` no teammate has, then the front desk answers it and names the closest handle, as in Slack. no coverage: not built yet; planned as a host test reusing Slack's closest-match

### Transcript

- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given your sent message with a known `@handle`, when it shows, then the handle is a teammate pill and not a file link. Anything that fails the teammate test above stays a file link. no coverage: not built yet; planned as a LinkifyTests case and a transcript gallery story
- A pill for a teammate that was deleted later falls back to plain `@handle` text, never to a file link.

## Interactions

Status: confirmed by @8bit-echo in conversation, 2026-12-18

- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a teammate row in the picker, when it is picked, then `@handle ` is inserted and the picker closes. no coverage: not built yet; planned as a ComposerModel test
- [Mac] [Windows/Linux] [Web] Given the picker shows teammates and files, when ↑ and ↓ move the selection, then it runs through teammates and then files as one list. no coverage: keyboard steps aren't tested yet
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a teammate pill in your message, when it is clicked or tapped, then the teammate's page opens. no coverage: not built yet
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a "Sent to @handle" line in the front desk's conversation, when it is clicked or tapped, then that teammate's conversation opens at your message. no coverage: not built yet
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given an "Asked @handle" card, when it is opened, then it shows the question and the answer, with a link to the teammate's conversation. no coverage: not built yet

## Platform notes

Status: confirmed by @8bit-echo in conversation, 2026-12-18

- **All platforms:** the note, the hand-off and the front desk's routing happen on the host. Every client gets them the moment the host has them, even before its picker shows teammates.

## Conformance

Status: confirmed by @8bit-echo in conversation, 2026-12-18

| Platform      | Status  | Notes                                                                                |
| ------------- | ------- | ------------------------------------------------------------------------------------ |
| Mac           | Missing | Not built. Today `@handle` is a file mention and session agents can't ask teammates. |
| iPhone        | Missing | Not built.                                                                           |
| iPad          | Missing | Not built.                                                                           |
| Windows/Linux | Missing | Not built.                                                                           |
| Android       | Missing | Not built.                                                                           |
| Web           | Missing | Not built.                                                                           |

## Open questions

None at the moment.

## Implementations

- Host: `packages/host/src/services/mcp/teammateTools.ts`, `packages/host/src/services/agent/agentService.ts`, `packages/host/src/services/teammate/threads.ts`, `packages/host/src/services/slack/routing.ts`
- Mac: `clients/apple/ArgusUI/Sources/ArgusUI/Views/ChatInput/MentionPicker.swift`, `clients/apple/ArgusUI/Sources/ArgusUI/Views/ChatInput/MacChatInputLists.swift`, `clients/apple/ArgusCore/Sources/ArgusCore/Transcript/FileLinks.swift`
- iPhone/iPad: `clients/apple/ArgusUI/Sources/ArgusUI/Views/ChatInput/PhoneMentionList.swift`
- Windows/Linux: `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/composer/MentionPicker.kt`, `clients/android/ui/src/desktopMain/kotlin/dev/houwert/argus/ui/composer/ComposerPlatform.desktop.kt`
- Android: `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/composer/PhoneMentionList.kt`, `clients/android/core/src/main/kotlin/dev/houwert/argus/core/transcript/FileLinks.kt`
- Web: `clients/argus-web/src/ui/useMentionPicker.ts`, `packages/peacock/src/components/FileMentionPicker/FileMentionPicker.tsx`
