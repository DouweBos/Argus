# Simple transcript

The chat as someone who doesn't read code sees it, for apps that embed Argus's transcript in simple mode (Proteus): every message the agent writes, each turn's tool calls folded into one plain line, the last screenshot it took, and any decision waiting on the user.

**Level:** component<br>
**Leads:** iPhone<br>
**Uses:** Not applicable.<br>
**Used by:** embedders that ask for the simple transcript

## Anatomy

Status: observed

Per turn, in order: the user's message; every message the agent writes in it, in the order written; one line for its tool calls ("Updating your app" while it works, up to two phrases like "Updated your app · Tried it on the iPhone" once done); a card for each call waiting on the user; the last image the agent looked at; and what it says after its last call.

## States

Status: observed

| State          | What shows                                                                    |
| -------------- | ----------------------------------------------------------------------------- |
| Working        | The agent's messages so far, then the line saying what it's doing now.        |
| Done           | Its messages, the line with what it did, its last screenshot, then its reply. |
| Looked around  | Only its messages: a turn that only read and searched gets no line.           |
| Waiting on you | A card asking for the waiting call in plain words.                            |

## Rules

Status: confirmed by @DouweBos (Proteus chat, 2026-12-17)

- [Mac] [iPhone] [Android] [Web] Given the agent writes an update between tool calls, when the transcript shows, then the whole update is there in order, so nothing seen in a summary elsewhere is missing from the chat. test `SimpleTranscriptTests.swift#updates`
- [Mac] [iPhone] [Android] [Web] Given a finished turn, when it shows, then its calls are one line, followed by its last screenshot and its reply. test `SimpleTranscriptTests.swift#finished`
- [Mac] [iPhone] [Android] [Web] Given a turn that only read and searched, when it shows, then no line is added for it. test `simpleTranscript.test.ts`

## Interactions

Status: observed

Not applicable. The rows are read-only; a decision card's buttons are its own.

## Platform notes

Status: observed

Not applicable. The same items on every platform, from twin implementations sharing their tests.

## Conformance

Status: observed

| Platform      | Status  | Notes |
| ------------- | ------- | ----- |
| iPhone        | Leads   |       |
| Mac           | Matches |       |
| iPad          | Matches |       |
| Android       | Matches |       |
| Windows/Linux | Matches |       |
| Web           | Matches |       |

## Open questions

- Should a long run of updates fold behind a "Show earlier updates" once the turn is done? Owner: @DouweBos

## Implementations

- Mac and iPhone/iPad: `clients/apple/ArgusCore/Sources/ArgusCore/Transcript/SimpleTranscript.swift`, `clients/apple/ArgusUI/Sources/ArgusUI/Views/SimpleTranscriptRows.swift`
- Android and Windows/Linux: `clients/android/core/src/main/kotlin/dev/houwert/argus/core/transcript/SimpleTranscript.kt`, `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/transcript/SimpleTranscriptViews.kt`
- Web: `packages/client-core/src/transcript/simpleTranscript.ts`, `clients/argus-web/src/ui/transcript/SimpleTranscriptRows.tsx`
