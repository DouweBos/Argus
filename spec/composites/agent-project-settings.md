# Agent project settings

An agent working in a project can read and change that project's settings (run commands, setup steps, worktree files) as it builds the project, so a project from a blueprint ends up with settings that fit it. Each change shows in the agent's chat as a change card with Undo, the same card the Assistant shows.

**Level:** composite<br>
**Leads:** both<br>
**Uses:** the Assistant's change card ([Argus Assistant](assistant.md))<br>
**Used by:** project agents, blueprint runs

## Anatomy

Status: confirmed by @douwe in conversation 2026-12-18

1. **`get_project_settings`**: an Argus tool that returns the agent's project's settings and every key it can set, with each key's type and description.
2. **`update_project_settings`**: an Argus tool that changes keys in the agent's project's settings. Null resets a key to its default; lists and objects are replaced whole.
3. **Change card**: the tool's result in the agent's chat, titled "Project Settings", with each changed key's before and after values and Undo.

## States

Status: confirmed by @douwe in conversation 2026-12-18

| State   | What shows                                                                |
| ------- | ------------------------------------------------------------------------- |
| Changed | The card lists each key with before → after, and Undo.                    |
| Undone  | The values are struck through and an "undone" badge replaces Undo.        |
| Stale   | After a host restart the change can't be undone: the card shows no Undo.  |
| Refused | An unknown key or a value that doesn't fit: the tool call fails, no card. |

## Rules

Status: confirmed by @douwe in conversation 2026-12-18

- Given an agent in a project's session (its root or a worktree), when it lists its tools, then it has `get_project_settings` and `update_project_settings`, scoped to that project only: it can't name another project. test `projectSettingsTools.test.ts#changes its own project's settings and returns a change card`
- Given an automation run, a teammate conversation, a scratch pad or the Assistant, when it lists its tools, then it has neither tool: nobody is watching those chats to undo a change, and the Assistant has its own. test `projectSettingsTools.test.ts#is not offered outside a project's own sessions`
- Given a change, when it's applied, then only keys from the settings catalog can be written, the same keys the Project Settings sheet edits. test `projectSettingsTools.test.ts#refuses keys outside the catalog`
- Given a blueprint run, when its agent starts, then its brief asks it to set the project's settings to fit what it built, starting from the ones it was created with. test `prompt.test.ts#asks for the project's settings`
- [Mac] [iPhone] [iPad] [Windows/Linux] [Android] [Web] Given an agent's change card, when it shows outside the Assistant, then its Undo state is loaded from the host so Undo works there too. test `AssistantChangeStoreTests.swift#ensureLoadsOnce`, test `AssistantChangeEnsureTest.kt#loadsAnUnknownChangeOnce`, test `assistant.test.ts#loads an unknown change once`
- Given a new Assistant chat, when the old one's changes are cleared, then an agent's changes stay undoable. test `projectSettingsTools.test.ts#keeps agents' changes when the assistant starts over`

## Interactions

Status: confirmed by @douwe in conversation 2026-12-18

- Undo puts back the values the change replaced, leaving keys it didn't touch alone, as the Assistant's Undo does.

## Platform notes

Status: confirmed by @douwe in conversation 2026-12-18

- The tools are host-side; every client shows the same change card it shows for the Assistant.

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

- Host: `packages/host/src/services/mcp/projectSettingsTools.ts`, `packages/host/src/services/assistant/settings.ts`, `packages/host/src/services/assistant/undo.ts`, `packages/host/src/services/blueprint/prompt.ts`
- Mac and iPhone/iPad: `clients/apple/ArgusUI/Sources/ArgusUI/Views/Assistant/AssistantChangeCard.swift`
- Windows/Linux and Android: `clients/android/ui/src/commonMain/kotlin/dev/houwert/argus/ui/transcript/AssistantChangeCard.kt`
- Web: `clients/argus-web/src/ui/assistant/AssistantChange.tsx`
