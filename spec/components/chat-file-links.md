# Chat file links

A file path in a chat message, such as `src/app.ts:12` or an absolute path to a screenshot an agent saved, is drawn as a link that opens the file.

**Level:** component<br>
**Leads:** both<br>
**Used by:** agent messages and tool output in every chat

## Anatomy

Status: observed

- A path with a known file extension, optionally followed by `:line` and `:column`, is underlined as a link. URLs stay URLs.
- An image opens in the image viewer. Any other file opens in the file viewer at its line.

## States

Status: observed

| State       | What shows                                                      |
| ----------- | --------------------------------------------------------------- |
| Openable    | The path underlined; a tap opens it                             |
| Not allowed | On a phone, the file screen says why the computer won't show it |

## Rules

Status: observed

- [iPhone] [Android] Given a path inside the chat's session worktree, when it is tapped, then the computer serves it. test `filesRemote.test.ts#reads a session file`
- [iPhone] [Android] Given an absolute path in another project, or a link escaping the worktree, when it is tapped, then the computer refuses it. test `filesRemote.test.ts#refuses absolute paths and other projects, even through a symlink`
- [iPhone] [Android] Given an absolute path inside the temp folder (scratchpad) of an agent that ran in this chat's session, running or stopped, when it is tapped, then the computer serves it; another session's agent's folder is refused. test `filesRemote.test.ts#reads a file in the scratchpad of an agent from this session only` (confirmed by @DouweBos on 2027-01-02)
- [Mac] [Windows/Linux] Given a path in an agent's temp folder, when it is opened, then the computer serves it, like a worktree or registered project. test `operations.test.ts#allows a file in an agent's temp folder, where its scratchpad lives`

## Interactions

Status: observed

- [iPhone] Given an image path, when it is tapped, then the image viewer opens at it; any other file opens the file screen at its line. no coverage: tapping isn't driven in a story

## Platform notes

Status: observed

- **Phones:** only monitor access is needed, so a phone sees the session's own worktree and its agents' scratchpads, never another project.
- **Temp folders are deleted** when their agent is forgotten, and at the computer's next start; a link to one then fails to open.

## Conformance

Status: observed

| Platform      | Status     | Notes                                |
| ------------- | ---------- | ------------------------------------ |
| Mac           | Leads      |                                      |
| iPhone        | Leads      |                                      |
| iPad          | Matches    | The iPhone app's view                |
| Windows/Linux | Unverified | Same host rules; not checked by hand |
| Android       | Unverified | Same host rules; not checked by hand |
| Web           | Unverified |                                      |

## Open questions

- Should videos from a scratchpad (`.mov`, `.mp4`) play on a phone? Owner: @DouweBos

## Implementations

- Host, phones: `packages/host/src/services/remote/filesRemote.ts`
- Host, desktop: `packages/host/src/services/file/operations.ts`
- Link detection: `clients/apple/ArgusCore/Sources/ArgusCore/Transcript/FileLinks.swift`
- iPhone: `clients/apple/ArgusRemote/Screens/AgentView.swift`
