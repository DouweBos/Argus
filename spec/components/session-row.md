# Session row

One session in a list: a status dot, its title, an optional line under it, and trailing badges. Every session list draws it: the sidebar, Needs you, a project's list, scratch pads.

**Level:** component<br>
**Leads:** both<br>
**Used by:** [Sidebar](../composites/sidebar.md), [Session triage](../composites/session-triage.md)

## Anatomy

Status: observed

Leading to trailing:

1. **Status dot** — only when something is happening (see States). Pulses while busy.
2. **Title** — one line, truncated. A muted glyph follows it when the session's notifications are muted.
3. **Detail line** (optional) — one line, muted; red for a setup error.
4. **Trailing** — either a progress indicator, or a row of badges.

## States

Status: observed

### Dot

| Session state                                             | Dot             |
| --------------------------------------------------------- | --------------- |
| Setup failed                                              | Red             |
| An agent waiting on you (permission, question, plan)      | Yellow          |
| Working (an agent running, setting up, pausing, resuming) | Accent, pulsing |
| A turn finished, unread                                   | Accent          |
| Idle, deleting, drive missing                             | None            |

### Detail line

The first that applies:

| Session state                        | Detail line                                                                                                                                                                          |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Pausing / resuming / paused          | "Pausing…", "Resuming…" or "Paused", then the pause error if any                                                                                                                     |
| Drive missing                        | "<Volume> unavailable"                                                                                                                                                               |
| Setting up / deleting / setup failed | "Setting up", "Deleting", or the setup error                                                                                                                                         |
| Ready                                | The caption (e.g. the project name in Needs you, "On top of <parent>" for a stacked session apart from its parent) and the status note, joined with " · "; nothing if both are empty |

### Trailing

| Session state                  | Trailing                                                                                                                                                                       |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Setting up with known progress | Circular progress                                                                                                                                                              |
| Pausing or resuming            | Spinner                                                                                                                                                                        |
| Paused                         | Pause glyph                                                                                                                                                                    |
| Drive missing                  | Drive glyph                                                                                                                                                                    |
| Otherwise                      | In order, each only when it applies: snooze glyph · set status glyph · ahead/behind counts · stack layers (when more than 1) · pull request state · age of last agent activity |

### Whole row

| Session state                         | Row                                                             |
| ------------------------------------- | --------------------------------------------------------------- |
| Drive missing                         | 50% opacity, not clickable                                      |
| Paused                                | 75% opacity                                                     |
| Selected                              | Selection fill                                                  |
| Compare slot                          | Indented one level under its run's header, titled by its runner |
| Stacked on a session in the same list | Indented under its parent with a stack arrow in the gutter      |

## Rules

Status: observed

- [Mac] [iPhone] [iPad] Given a session setting up or whose setup failed, when its row shows, then the detail line says "Setting up" or the error in red, with progress while setting up. story `sessions/setup/progress`, story `sessions/setup/failed`
- [Mac] [iPhone] [iPad] Given a paused or resuming session, when its row shows, then it is dimmed with a pause glyph or a spinner. story `sessions/paused`, story `sessions/paused/resuming`
- [Mac] Given a session with a pull request, when its row shows, then the pull request's state shows in the trailing badges. story `sessions/sidebar-rows/pull-requests`
- [Mac] Given a session ahead of or behind its upstream, when its row shows, then the ↑/↓ counts show in the trailing badges. story `sessions/sidebar-rows/sync`
- [Mac] [iPhone] [iPad] Given a narrow row, when the title is long, then the title truncates and the age never wraps. story `sessions/sidebar`
- [Mac] [iPad] Given a session listed in two places (its project and Needs you), when it is selected, then both rows show as selected. no coverage: no story selects a needs-you session

## Interactions

Status: observed

- [Mac] [iPhone] [iPad] Given any session row, when the user clicks or taps it, then the session opens. no coverage: navigation isn't tested from the row
- [Mac] [iPhone] [iPad] Given any session row, when the user opens its context menu or long-presses it, then it offers Open in New Tab (desktop), watch pull request, status, mark done or back to active, mark read or unread, snooze, archive or restore, pause or resume, new session on top, restack and land stack (ready worktrees), rename and delete. no coverage: menus aren't rendered in the gallery
- [Mac] Given a worktree session, when the pointer rests on its row, then a hover card shows its branch, git status and activity; a scratch pad shows a tooltip instead. no coverage: hover cards aren't rendered in the gallery

## Platform notes

Status: observed

- **iPhone, Android:** "detailed" rows also show the branch and agent count under the title, and diff line counts in the trailing badges, since there is no hover card.

## Conformance

Status: observed

| Platform      | Status     | Notes |
| ------------- | ---------- | ----- |
| Mac           | Leads      |       |
| iPhone        | Leads      |       |
| iPad          | Matches    |       |
| Windows/Linux | Unverified |       |
| Android       | Unverified |       |
| Web           | Unverified |       |

## Open questions

- Should the pulsing dot of a working session pulse on every platform, or is a static accent dot enough on Android and Windows/Linux? Owner: @DouweBos

## Implementations

- Mac, iPhone, iPad: `clients/apple/ArgusUI/Sources/ArgusUI/Views/SessionRow.swift` (Mac wrapper: `clients/apple/ArgusDesktop/Shell/Sidebar/SidebarSessionRow.swift`)
- Windows/Linux: `clients/android/desktop/src/main/kotlin/dev/houwert/argus/desktop/shell/SidebarProjects.kt`
- Android: `clients/android/screens/src/commonMain/kotlin/dev/houwert/argus/app/screens/home/HomeProjectSection.kt`
