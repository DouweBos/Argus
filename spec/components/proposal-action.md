# Proposal action

The one primary button on an automation's proposal card: what the run wants you to do about it. The run picks its kind and label; Argus does the work when it can, and hands it to you when it can't.

**Level:** component<br>
**Leads:** both<br>
**Used by:** [Automation detail](../composites/automation-detail.md)

## Anatomy

Status: confirmed by @douwe in conversation on 2026-12-15 (copy command; the other kinds are read from the code)

1. **Primary button**, first in the card's footer, before Request Revision, Mark as Done and Dismiss. Its label is the run's ("Start", "Open PR #6478", "Copy Command").
2. **Command** (copy command only): the command in a monospaced code block between the rationale and the footer, so you see exactly what you copy.

## States

Status: confirmed by @douwe in conversation on 2026-12-15 (copy command; the other kinds are read from the code)

| Kind             | What the button does                                                          | Confirmed first                                 |
| ---------------- | ----------------------------------------------------------------------------- | ----------------------------------------------- |
| `start_session`  | Starts an agent on the work in a new worktree; Start with Note beside it      | No                                              |
| `open_url`       | Opens the link                                                                | No                                              |
| `delete_branch`  | Deletes the branch                                                            | Yes, naming the `git branch` command            |
| `delete_session` | Deletes the session's worktree, leaving its branch                            | Yes                                             |
| `delete_paths`   | Deletes the files and folders                                                 | Yes, in a sheet listing each path with its size |
| `copy_command`   | Copies the command to the clipboard; the label reads "Copied" for two seconds | No: copying runs nothing                        |
| None             | No primary button; the rest of the footer stays                               | —                                               |

## Rules

Status: confirmed by @douwe in conversation on 2026-12-15 (copy command; the other kinds are read from the code)

- The run asks for a `copy_command` when the fix is a command you should run yourself and none of the kinds Argus carries out fits: deleting a simulator, pruning a package store. Argus never runs the command.
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a proposal whose action is `copy_command`, when its card shows, then the command shows in a code block and the primary button copies it. story `inbox/proposal-copy-command`, test `ProposalCardContentTests.swift#copyCommand`, test `ProposalCtaTest.kt#aCopyCommandCarriesItsCommand`, test `ProposalCardFor.test.tsx#copies the command and reads Copied for two seconds`
- A `copy_command` with an empty command has no button, like any action missing what it acts on, and so does a kind the client doesn't know.
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given a copied command, when the button is pressed, then the proposal stays pending: you mark it done once you've run it. test `InboxStoreTests.swift#copiedCommand`, test `ProposalCopyCommandTest.kt#aCopiedCommandCountsAsHandledWithoutAskingTheHost`, test `ProposalCardFor.test.tsx#leaves the proposal pending`

## Interactions

Status: confirmed by @douwe in conversation on 2026-12-15 (copy command; the other kinds are read from the code)

- Pressing any primary button sends the platform's proposal-handled event with its action (`accept`, `cleanup`, `copy_command`); opening a link sends nothing.

## Platform notes

Status: observed

- **Windows/Linux:** sends no proposal-handled event for any of the buttons; the desktop has no such event yet.
- **iPhone, iPad, Android:** the copied command lands on the phone's clipboard; Universal Clipboard (or pasting it into a chat) carries it to a computer.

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

- iPhone builds from before this change can't read a proposal whose button they don't know, so a `copy_command` proposal breaks their inbox until they update. Is that acceptable, or should the host leave the button off for clients that don't know it? Owner: @douwe

## Implementations

- Host: `packages/host/src/services/automation/proposals/cta.ts`; the run's tool: `packages/host/src/services/mcp/automationTools.ts`
- Mac, iPhone, iPad: `clients/apple/ArgusUI/Sources/ArgusUI/Views/ProposalCard.swift`
- Android, Windows/Linux: `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/inbox/ProposalCard.kt`
- Web: `clients/argus-web/src/ui/automations/ProposalCardFor.tsx`; shared: `packages/client-core/src/proposals.ts`
