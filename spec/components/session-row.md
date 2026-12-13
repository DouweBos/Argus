# Session row

One session in a list: a status dot, its title, an optional line under it, and trailing badges. Every session list draws it: the sidebar, Needs you, a project's list, scratch pads.

**Level:** component
**Leads:** both
**Used by:** [Sidebar](../composites/sidebar.md), [Session triage](../composites/session-triage.md)

## Anatomy

Leading to trailing:

1. **Status dot** — only when something is happening (see States). Pulses while busy.
2. **Title** — one line, truncated. A muted glyph follows it when the session's notifications are muted.
3. **Detail line** (optional) — one line, muted; red for a setup error.
4. **Trailing** — either a progress indicator, or a row of badges.

## States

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

- The age never wraps; the title truncates first.
- A session that is in two places at once (its project and Needs you) shows as selected in both.

## Interactions

| Action                    | Result                                                                                                                                                                                                                           |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Click / tap               | Opens the session                                                                                                                                                                                                                |
| Context menu / long press | Open in New Tab (desktop) · watch pull request · status, mark done or back to active, mark read/unread, snooze, archive or restore, pause or resume · new session on top, restack, land stack (ready worktrees) · rename, delete |
| Hover (desktop)           | Hover card with branch, git status and activity; scratch pads show a tooltip instead                                                                                                                                             |

## Platform notes

- **iPhone, Android:** "detailed" rows also show the branch and agent count under the title, and diff line counts in the trailing badges, since there is no hover card.

## Conformance

| Platform      | Status     | Notes |
| ------------- | ---------- | ----- |
| Mac           | Leads      |       |
| iPhone        | Leads      |       |
| iPad          | Matches    |       |
| Windows/Linux | Unverified |       |
| Android       | Unverified |       |
| Web           | Unverified |       |

## Implementations

- Mac, iPhone, iPad: `clients/apple/ArgusUI/Sources/ArgusUI/Views/SessionRow.swift` (Mac wrapper: `clients/apple/ArgusDesktop/Shell/Sidebar/SidebarSessionRow.swift`)
- Windows/Linux: `clients/android/desktop/src/main/kotlin/dev/houwert/argus/desktop/shell/SidebarProjects.kt` (`SidebarSessionRow`)
- Android: `clients/android/screens/src/commonMain/kotlin/dev/houwert/argus/app/screens/home/HomeProjectSection.kt` (`SessionListRowView`)
