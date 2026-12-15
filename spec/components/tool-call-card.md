# Tool call card

One tool call an agent made, in the transcript: a one-line header that opens to show what the tool was asked and what came back.

**Level:** component<br>
**Leads:** both<br>
**Uses:** [MCP app](mcp-app.md), [Plan approval](plan-approval.md), [Actions run card](actions-run-card.md)

## Anatomy

Status: observed

1. **Header** — a chevron (a spinner while a subagent or background task works), the tool's name, a one-line summary of its input, edit stats (`+n` / `-n`) for edits and writes, and badges: needs approval / needs you, not answered, error, running, or the background task's status. Path tools also get an open button that opens the file.
2. **Collapsed preview** — an edit's diff, or a subagent's latest calls; nothing for other tools.
3. **Expanded body** — the input (a diff, a plan, answered questions, a shell command, or labelled fields, never raw JSON), the result (text, clipped at 500 characters where the platform draws plain text, and images), and a subagent's own activity, nested up to three levels.
4. **MCP app** — for an MCP tool whose server ships one, the [MCP app](mcp-app.md) under the card.
5. **Watched CI** — for a shell call running `gh run watch <id>` or `gh pr checks <n> --watch`, the [Actions run card](actions-run-card.md) or the pull request's card with its live checks under the card (confirmed by @DouweBos).

Some calls show as their own card instead: push notifications, assistant changes and artifact links.

## States

Status: observed

| State          | What shows                                                 |
| -------------- | ---------------------------------------------------------- |
| Collapsed      | Header, and the collapsed preview when there is one        |
| Expanded       | Header and the expanded body                               |
| Pending        | Expanded with a warning border; it can't be collapsed      |
| Failed         | An error border and the error badge                        |
| Expired prompt | Not answered badge; the result isn't repeated              |
| Image read     | Expanded from the start when the auto-expand setting is on |

## Rules

Status: observed

- [Mac] [iPhone] Given a prompt that lapsed, when the transcript shows its call, then the card shows the not answered badge. story `transcript/question-expired-card`
- [Mac] [iPhone] Given a call waiting on the user, when the transcript shows it, then the card stays open and can't be collapsed. story `transcript/permission`
- [Mac] [iPhone] Given an MCP tool whose server ships an app, when the call shows, then its app sits under the card. story `transcript/mcp-app`

## Interactions

Status: observed

- [Mac] [iPhone] Given a card that isn't pending, when the user clicks its header, then it opens or closes. no coverage: tapping isn't driven in a story

## Platform notes

Status: observed

- **Mac:** a recycled transcript row keeps each card's open state in the list, and the command, output and file links render as selectable text.

## Conformance

Status: observed

| Platform      | Status     | Notes                   |
| ------------- | ---------- | ----------------------- |
| Mac           | Leads      |                         |
| iPhone        | Leads      |                         |
| iPad          | Matches    | Same view as the iPhone |
| Windows/Linux | Unverified |                         |
| Android       | Unverified |                         |
| Web           | Unverified |                         |

## Open questions

- Should a card whose MCP app shows the result still repeat that result as text when opened? Owner: @DouweBos

## Implementations

- Mac, iPhone, iPad: `clients/apple/ArgusUI/Sources/ArgusUI/Views/ToolCallCard.swift`
