# Stalled chat card

The card above the composer when a running agent's last turn was refused and it can't go on by itself: its plan's usage limit is spent, or its Claude account is signed out. It offers what lets the chat continue: signing in again, another of the user's Claude accounts, or another agent that picks up from the chat so far.

**Level:** component<br>
**Leads:** both<br>
**Used by:** the agent's chat

## Anatomy

Status: observed

1. **Title**: an icon and the reason, in the warning tone: "Usage limit reached" or "Signed out of Claude".
2. **Subtitle**: one line on what the rows do (see States).
3. **Sign In Again** (Signed out only): a primary button on its own line under the subtitle.
4. **Account rows**: per other signed-in Claude account, its label, its email or plan muted, and a usage caption ("Weekly 58% left · Resets in 4h 29m", or "Usage unknown"), with **Continue here** trailing.
5. **Runner rows**: per other installed runner, its icon and name, "New agent in this worktree", and **Continue here** trailing.
6. **Spawned agents** (when any are stalled on the same reason): a checkbox "Also continue its spawned agent(s)", on by default.
7. **Error**: one line in the error tone when the last action failed.

The rows scroll past 220 points, so a long list never pushes the card off screen. The card sits on the warning-soft surface with a warning border.

## States

Status: observed

| State                       | Subtitle                                                                                     |
| --------------------------- | -------------------------------------------------------------------------------------------- |
| Limit, accounts only        | Continue this chat on another of your accounts. Its plan will be used from here on.          |
| Limit, runners only         | Continue this chat on another agent. It picks up from the chat so far.                       |
| Limit, accounts and runners | Continue this chat on another of your accounts, or on another agent that picks up from here. |
| Working                     | The picked row's button turns into a spinner; every other button is disabled.                |
| Failed                      | The error line under the rows; the buttons work again.                                       |
| Watch-only device           | Title, subtitle and rows without any buttons or checkbox.                                    |

### Signed out

Status: confirmed by @douwe in conversation 2026-12-18

| State                    | Subtitle                                                                                                        |
| ------------------------ | --------------------------------------------------------------------------------------------------------------- |
| Signed out               | _Account_ needs signing in again before this chat can go on. Or continue on another of your accounts or agents. |
| Signed out, nowhere else | _Account_ needs signing in again before this chat can go on.                                                    |

_Account_ is the agent's account label, else its email, else "This Claude account".

## Rules

Status: observed

- **Moving is always the user's pick**, except when the project opts into switching accounts at a limit: plans may belong to different employers.
- A spent account, a signed-out one and the agent's own never show as rows.
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given an agent stalled on a usage limit with another signed-in account, when the chat shows, then the card offers that account and Continue here moves the chat to it and sends "continue". test `LimitHandoffCardTests.swift#shows`, story `composer/limit-handoff`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a stopped agent, when the chat shows, then no card shows: the stopped notice explains instead. test `LimitHandoffCardTests.swift#stalled`

### Signed out

Status: confirmed by @douwe in conversation 2026-12-18

- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a running agent whose turn was refused because its Claude account is signed out, when the chat shows, then the card says "Signed out of Claude" with Sign In Again, the other signed-in accounts and the other runners. test `authStall.test.ts#offers the other signed-in accounts, never a signed-out one`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given the card, when a later turn gets through, the agent moves to another account or runner, or the account signs in again, then the card goes away. test `authStall.test.ts#starts on a refused turn and ends on one that gets through`, test `authStall.test.ts#moves to another account, continues and drops the card`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a chat stalled on its sign-in, when its account signs in again (from the card or from Settings), then the chat resumes in a fresh process and continues where it stopped. test `authStall.test.ts#picks the chat up in a fresh process once its account signs in again`
- The agent process stays alive after the refusal, so this card, not the stopped notice, is what explains it; once the process exits, the stopped notice's "Signed out of Claude" takes over.

## Interactions

Status: observed

- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given the card, when the user picks Continue here on a runner, then a new agent on that runner starts in the same worktree, seeded with the chat, and the chat opens it. no coverage: the galleries don't click

### Signed out

Status: confirmed by @douwe in conversation 2026-12-18

- [Mac] Given Sign In Again, when the user clicks it, then Settings → Accounts opens and starts signing that account in. no coverage: the gallery doesn't click
- [iPhone] [iPad] [Android] Given Sign In Again, when the user taps it, then the account's sign-in sheet opens on the paired computer's sign-in flow (the link, then the pasted code). no coverage: the galleries don't tap
- [Windows/Linux] [Web] Given Sign In Again, when the user clicks it, then the Claude accounts screen opens and starts signing that account in. no coverage: neither has a gallery that clicks

## Platform notes

Status: observed

- **iPhone, iPad, Android:** a phone can't take the browser callback, so its sign-in always ends with pasting the code the browser shows.

## Conformance

Status: observed

| Platform      | Status | Notes                                 |
| ------------- | ------ | ------------------------------------- |
| Mac           | Drift  | Signed out: not built yet (host only) |
| iPhone        | Drift  | Signed out: not built yet (host only) |
| iPad          | Drift  | Signed out: not built yet (host only) |
| Windows/Linux | Drift  | Signed out: not built yet (host only) |
| Android       | Drift  | Signed out: not built yet (host only) |
| Web           | Drift  | Signed out: not built yet (host only) |

## Open questions

- None.

## Implementations

- Host: `packages/claude-accounts/src/authStall.ts`, `packages/claude-accounts/src/limitResume.ts`, `packages/claude-accounts/src/limitHandoff.ts`, `packages/claude-accounts/src/accountSwitch.ts`, `packages/host/src/services/agent/agentService.ts`
- Mac and iPhone/iPad: `clients/apple/ArgusUI/Sources/ArgusUI/Views/ChatInput/LimitHandoffCard.swift`
- Windows/Linux and Android: `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/composer/LimitHandoffCard.kt`
- Web: `clients/argus-web/src/ui/transcript/LimitHandoff.tsx`
