# Chat export

Saves one chat as a Markdown or JSON file, to attach to a PR or ticket, hand to someone, or keep. Reached from the agent tab menu, the command palette and a saved chat's menu in history.

**Level:** composite<br>
**Leads:** Mac | iPhone<br>
**Uses:** the agent tab menu, the command palette, the system save panel / share sheet<br>
**Used by:** none

## Anatomy

Status: observed

- **Menu item:** "Export Chat" in the agent tab menu, after "Copy Agent ID". On the phones "Share chat" in the tab's long-press menu.
- **History row:** the same item in a saved chat's menu (the session's chat history on the desktop and web, Recent chats on the phones), for a chat whose agent is gone.
- **Palette command:** "Export Chat", acting on the focused chat.
- **Save panel** (desktop): file name from the chat title (`<title>.md`), a Markdown / JSON format popup, the user's last choice remembered.
- **Share sheet** (phones): a `.md` file, so it can go to Files, Mail, Slack or another app.

**The Markdown file:**

1. `# <title>`, then one line of metadata: branch, runner, model, start date, and cost when known. No paths, no repo root.
2. Each turn under `## You` (or the huddle guest's name) / `## Agent`, its text as the agent wrote it, so code blocks and lists survive.
3. Each tool call on one line under the turn it belongs to: `- **Read** \`src/app.ts\``, `- **Bash** \`pnpm test\``, `- **Agent** <description>`. Results, diffs and sub-agent transcripts are left out. A failed call gets `(failed)`.
4. Images become `[image]`. Notes and dividers (runner switch, wake, handoff) become one italic line.
5. A chat still running exports what it has so far, ending with `_Still running._`

**The JSON file:** The saved conversation as history stores it: title, branch, model, runner, cost, timestamps and `messages`. On-disk-only fields (the daemon offset) are left out. Image data stays in, so the file can be read back in full.

## States

Status: observed

| State   | What shows                                                            |
| ------- | --------------------------------------------------------------------- |
| Running | The file holds the chat so far, ending with `_Still running._`        |
| Stopped | The whole chat, from the tab or from a saved chat in history.         |
| Empty   | Mac: Export Chat is disabled. Elsewhere: a file with the header only. |
| Failed  | An alert says the export failed; no file is written.                  |

## Rules

Status: observed

- [Mac] [iPhone] Given a live or a stopped chat, when it is exported, then the file holds every message up to now. test `chatExport.test.ts#renders a Claude chat with a header, turns and one line per tool call`
- [Mac] [iPhone] Given a Claude chat and an ACP-runner chat, when each is exported as Markdown, then both read the same way (one renderer over the normalized messages). test `chatExport.test.ts#renders an ACP-runner chat the same way`
- [Mac] Given an empty chat (no messages), when its tab menu opens, then "Export Chat" is disabled. no coverage: menu state
- [Mac] Given an export, when it fails (chat gone, write refused), then an alert says so; nothing is half-written. no coverage: error path
- [iPhone] Given a monitor-only phone, when it opens a chat tab's menu, then Share chat is offered: export is a read. no coverage: menu state

Scope and history rows confirmed by Douwe, 2026-12-28: every platform; open tabs and saved chats.

## Interactions

Status: observed

- [Mac] Given a chat tab, when the user picks Export Chat in its menu or the palette, then a save panel opens; Save writes the file in the chosen format. no coverage: system save panel
- [iPhone] Given a chat tab, when the user picks Share chat, then the share sheet opens with the Markdown file. no coverage: system share sheet

## Platform notes

Status: observed

- **iPhone / Android:** Markdown only, through the share sheet. JSON is for tools, which live on a computer. The iPhone also offers Share chat in the session details sheet, since a monitor-only phone with one agent has no tab strip.
- **Windows/Linux:** the agent tab menu is the shared bottom sheet, so Export Chat sits there; the save dialog is a file chooser with Markdown/JSON filters. No palette command yet: the palette has no agent-scoped commands.
- **Web:** downloads the file; the format is picked in a small menu. The action lives in the session context card (the tab strip has no per-tab menu) and in a saved chat's own view (history list rows have fixed buttons). The web has no command palette.
- **Empty chats:** only the Mac disables Export Chat for a chat with no messages; elsewhere the host returns a file with just the header.

## Conformance

Status: observed

| Platform      | Status  | Notes                                                     |
| ------------- | ------- | --------------------------------------------------------- |
| Mac           | Leads   | Tab menu, palette, saved-chat rows                        |
| iPhone        | Leads   | Tab menu, details sheet, Recent chats, stopped chat       |
| iPad          | Matches | Same as iPhone                                            |
| Windows/Linux | Drift   | No palette command                                        |
| Android       | Matches |                                                           |
| Web           | Drift   | Context card and saved chat view; no palette, no tab menu |

## Open questions

- None.

## Implementations

- Host: `packages/conversation/src/chatExport.ts`, command `export_chat`
- Mac: `clients/apple/ArgusDesktop/Shell/Session/AgentTabMenu.swift`
- iPhone/iPad: `clients/apple/ArgusRemote/Screens/SessionView.swift`
- Windows/Linux, Android: `clients/android/screens/src/commonMain/kotlin/dev/houwert/argus/app/screens/session/AgentTabMenu.kt`
- Web: `clients/argus-web/src/ui/useExportChatMenu.tsx`, `clients/argus-web/src/ui/shell/SessionContextCard.tsx`
