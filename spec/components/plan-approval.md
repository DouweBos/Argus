# Plan approval

The card an agent in plan mode shows when it proposes a plan: the plan in a height-limited box, and the user's answers to it. It sits inline in the transcript, on the pending call.

**Level:** component<br>
**Leads:** both

## Anatomy

Status: observed

1. **Plan box** — the plan as Markdown, on a tertiary background, at most 280 points tall (420 px on the web); longer plans scroll inside it.
2. **View full plan** — an expand button over the box's top-trailing corner, with its own backing so it stays legible over the text.
3. **Feedback** — a multi-line field, "Feedback (optional)".
4. **Actions** — Approve; Keep planning (empty feedback) or Send feedback (with feedback); Approve in new session (only when the plan's repo is known).

## States

Status: observed

| State            | What shows                                                                               |
| ---------------- | ---------------------------------------------------------------------------------------- |
| Short plan       | The box is as tall as the plan; nothing scrolls                                          |
| Long plan        | The box stops at its maximum height and scrolls inside                                   |
| Feedback empty   | Approve · Keep planning                                                                  |
| Feedback typed   | Approve · Send feedback (⌘↵ sends it on Apple platforms)                                 |
| Repo unknown     | No Approve in new session                                                                |
| Narrow (phone)   | The buttons stack full width instead of one row                                          |
| Full screen open | The whole plan, with the same feedback draft and actions below it                        |
| Answered         | The pending card is gone; the plan stays in the transcript, and full screen is read-only |

## Rules

Status: observed

- [Mac] [iPhone] Given an agent waiting on a plan, when its transcript shows, then the plan card sits on the pending call with the plan, feedback field and actions. story `transcript/plan`
- [Mac] Given a long plan in the transcript, when the user scrolls vertically with the pointer over the plan box, then the box scrolls first and the transcript only once the box reaches its end. no coverage: wheel handling isn't tested
- [Mac] [iPhone] [Android] Given feedback typed on the card, when the user opens the full screen plan, then the same draft is there, and either view's answer resolves the card. no coverage: the full screen plan has no story
- [Mac] [iPhone] [Android] Given Approve in new session, when the user picks it, then they confirm "Implement in a new session?" and the current session stays in plan mode. no coverage: the alert has no story

## Interactions

Status: observed

- [Mac] [iPhone] [Android] [Web] Given the card, when the user picks Approve, then the agent leaves plan mode and implements the plan. no coverage: answering isn't tested from the card
- [Mac] [iPhone] [Android] [Web] Given empty feedback, when the user picks Keep planning, then the agent keeps refining the plan. no coverage: answering isn't tested from the card
- [Mac] [iPhone] [Android] [Web] Given typed feedback, when the user sends it, then the agent gets the feedback and proposes an updated plan. no coverage: answering isn't tested from the card

## Platform notes

Status: observed

- **Mac:** the transcript is a table whose own scroll view takes vertical wheel gestures, so the Mac hands a gesture that starts over a plan box that can still move to the box instead.
- **Web:** the box is 420 px, matching its larger type.

## Conformance

Status: observed

| Platform      | Status     | Notes                   |
| ------------- | ---------- | ----------------------- |
| Mac           | Leads      |                         |
| iPhone        | Leads      |                         |
| iPad          | Matches    | Same view as the iPhone |
| Windows/Linux | Unverified | Shares the Android card |
| Android       | Matches    |                         |
| Web           | Unverified |                         |

## Open questions

- Should the Windows/Linux transcript hand a wheel over the plan box to the box the way the Mac does, or does Compose's nested scrolling already do that? Owner: @DouweBos

## Implementations

- Mac, iPhone, iPad: `clients/apple/ArgusUI/Sources/ArgusUI/Views/PermissionForms.swift` (Mac wheel handling: `clients/apple/ArgusDesktop/Shell/Transcript/TranscriptTable.swift`)
- Windows/Linux, Android: `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/transcript/PermissionForms.kt`
- Web: `packages/peacock/src/components/PlanApproval/PlanApproval.tsx`
