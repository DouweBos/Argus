# Agent message

A message that reached an agent's chat from another agent or from Argus itself rather than from the person at the composer: a prompt or follow-up an orchestrator sent with `spawn_agent`, `create_session`, `spawn_agents_batch` or `send_agent_message`, and the callback note Argus sends an orchestrator when a child it started stops.

**Level:** component<br>
**Leads:** both<br>
**Uses:** [Reference cards](../composites/reference-cards.md)<br>
**Used by:** [Transcript time](../composites/transcript-time.md)

## Anatomy

Status: observed

1. A badge naming where the message came from, above the text.
2. The message text, as Markdown, left-aligned like a reply rather than in a sent bubble.
3. Images the sender attached, if any.

## States

Status: confirmed by @douwe on 2026-12-30

| State                 | What shows                                                                                                                                                                               |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| From a named agent    | Badge `<sender session> → <tool>`, e.g. `Fix login → send_agent_message` (observed)                                                                                                      |
| From an unknown agent | Badge `MCP · <tool>` (observed)                                                                                                                                                          |
| Callback note         | Badge `Argus · Child agents`; text lists every child the note covers, one line each: its name as an agent link, its id, why it stopped and its git state, then where to read what it did |
| Callback, one child   | Same badge; the text opens `An agent you started stopped.`                                                                                                                               |
| Callback, merged      | Same badge; the text opens `N agents you started stopped.` with one line per child                                                                                                       |

Why a child stopped reads, per line:

| Reason       | Text                                                                                 |
| ------------ | ------------------------------------------------------------------------------------ |
| Idle         | `is idle (its turn ended)`                                                           |
| Needs answer | `needs an answer: a permission prompt` / `a question` / `a secret` / `plan approval` |
| Error        | `stopped on an error`                                                                |
| Stopped      | `stopped (its process exited)`                                                       |

Git state reads `N commits ahead of <base>, M behind, no uncommitted changes` or `…, K uncommitted changes`; `git state unknown` when it can't be read. The note never quotes the child's output.

## Rules

Status: confirmed by @douwe on 2026-12-30

- A callback is opt-in per child: `notify_parent: true` on `spawn_agent`, `create_session` with a `prompt`, or `spawn_agents_batch` (per entry or batch-wide) arms it; without it no note is ever sent.
- An armed child calls back each time it stops, once per stop, until the parent disarms it with `send_agent_message` and `notify_parent: false`. `send_agent_message` with `notify_parent: true` arms a child that wasn't; leaving it out keeps what the child had.
- A stop is the child's turn ending with nothing queued, the child waiting on a permission prompt, question, secret or plan approval, an error, or its process exiting.
- The note waits until the child has stayed stopped for about 5 seconds; children that stop within that window share one note. A child that starts working again before the note goes out drops out of it.
- An idle parent gets the note as a new turn; a parent mid-turn gets it when that turn ends.
- No note while the parent is blocked in `wait_for_agent` / `wait_for_any_agent` on that child, after the parent read the child with `get_agent_result`, `read_agent_transcript` or a wait since it stopped, or when the parent no longer runs. The parent is never resumed for a note.
- An arming survives a host restart; a child that stopped while the host was down calls back once its parent is back.
- [Mac] [iPhone] Given a parent whose children called back, when its chat shows, then the note shows as an agent message with the `Argus · Child agents` badge, not as a sent bubble. story `transcript/child-callback`
- [Windows/Linux] [Android] Given a callback note, when the chat shows, then its badge reads `Argus · Child agents`. test `TranscriptMessageBadgeTest.kt#parentCallbackBadge`
- [Web] Given a callback note, when the chat shows, then its badge reads `Argus · Child agents`. test `toolCallData.test.ts#labels a parent callback`

## Interactions

Status: observed

- [Mac] [iPhone] Given a callback note, when the user clicks or taps a child's name, then that agent opens. no coverage: agent links are covered by the reference-cards stories

## Platform notes

Status: observed

Not applicable. Every platform shows the same badge and text.

## Conformance

Status: confirmed by @douwe on 2026-12-30

| Platform      | Status  | Notes                                 |
| ------------- | ------- | ------------------------------------- |
| Mac           | Leads   |                                       |
| iPhone        | Leads   |                                       |
| iPad          | Matches | Shares the iPhone's transcript row    |
| Windows/Linux | Matches | Shares Android's `:ui` transcript row |
| Android       | Matches |                                       |
| Web           | Matches |                                       |

## Open questions

- Should a parent blocked in `wait_for_agent` hear that the child it waits on needs an answer? Today the wait keeps blocking and only the person gets Needs you. Owner: @douwe

## Implementations

- Mac: `clients/apple/ArgusDesktop/Shell/Transcript/TranscriptRows.swift`
- iPhone/iPad: `clients/apple/ArgusUI/Sources/ArgusUI/Views/TranscriptMessageView.swift`
- Windows/Linux: `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/transcript/TranscriptMessageView.kt`
- Android: `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/transcript/TranscriptMessageView.kt`
- Web: `clients/argus-web/src/ui/transcript/toolCallData.ts`
- Host: `packages/host/src/services/agent/parentCallbacks.ts`
