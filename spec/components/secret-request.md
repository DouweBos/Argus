# Secret request

The card an agent's `request_secret` shows: a masked field whose value goes to the host alone, never into the chat. It sits inline in the transcript, on the pending call.

**Level:** component<br>
**Leads:** both

## Anatomy

Status: observed

1. **Header**: a lock and the request's label.
2. **Reason**: what the agent says it needs the secret for, when it gave one.
3. **Secret field**: masked, monospaced, the label as its placeholder.
4. **Destination line**: where the value goes (a file or a run command's variable), and "It never appears in the chat."
5. **Feedback**: a plain multi-line field, "Feedback to the agent (optional)", as on the plan card. Unlike the secret, it goes into the chat.
6. **Actions**: Send securely (disabled while the secret field is empty); Decline (empty feedback) or Send feedback (with feedback).

## States

Status: observed

| State          | What shows                                                                               |
| -------------- | ---------------------------------------------------------------------------------------- |
| Empty          | Send securely is disabled · Decline                                                      |
| Secret typed   | Send securely is enabled; Return in the secret field sends it                            |
| Feedback typed | Decline becomes Send feedback (⌘↵ sends it on Apple platforms)                           |
| Narrow (phone) | The two buttons still share one row, half each                                           |
| Answered       | The pending card is gone; the call shows its outcome (provided, declined, feedback sent) |

## Rules

Status: observed

- [Mac] [iPhone] Given a secret and feedback both typed, when the user picks Send feedback, then only the feedback is sent and the secret field is cleared. test `SecretRequestForm.test.tsx#sends only the feedback and clears a secret typed alongside it`
- Given Decline with no feedback, when the agent gets the answer, then it's told the user won't share the secret and not to ask for it again. test `secretTools.test.ts#tells the agent the user declined`
- Given Send feedback, when the agent gets the answer, then it gets the user's feedback as written, and it may act on it, including asking again with a corrected request. test `secretTools.test.ts#hands the user's feedback to the agent`

## Interactions

Status: observed

- [Mac] [iPhone] [Android] [Web] Given the card, when the user picks Send securely, then the value goes to the host and the agent gets a path or a variable, never the value. no coverage: answering isn't tested from the card
- [Mac] [iPhone] [Android] [Web] Given the card, when the user picks Decline, then the request ends at once. no coverage: answering isn't tested from the card
- [Mac] [iPhone] [Android] [Web] Given typed feedback, when the user picks Send feedback, then the request ends and the agent gets the feedback. test `HostStoreTests.swift#secretFeedback`, test `HostStoreTest.kt#feedbackOnASecretCardGoesWithTheDecline`, test `capabilities.control.test.ts#passes feedback on with a decline`

## Platform notes

Status: observed

- **Web:** Decline is a ghost button and Send feedback a secondary one, as the web card already styled Decline; the desktop and phones use secondary for both.
- **Windows/Linux and Android:** no ⌘↵ / Ctrl+↵ shortcut for Send feedback, as on their plan card.

## Conformance

Status: observed

| Platform      | Status  | Notes |
| ------------- | ------- | ----- |
| Mac           | Leads   |       |
| iPhone        | Leads   |       |
| iPad          | Matches |       |
| Windows/Linux | Matches |       |
| Android       | Matches |       |
| Web           | Matches |       |

## Open questions

- None.

## Implementations

- Host: `packages/host/src/services/mcp/secretTools.ts`, `packages/host/src/services/secretRequest/requests.ts`
- Mac and iPhone/iPad: `clients/apple/ArgusUI/Sources/ArgusUI/Views/SecretRequestForm.swift`
- Windows/Linux and Android: `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/transcript/SecretRequestForm.kt`
- Web: `packages/peacock/src/components/SecretRequestForm/SecretRequestForm.tsx`
