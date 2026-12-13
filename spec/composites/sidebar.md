# Sidebar

The desktop window's left panel: search and quick actions, the main destinations, then every session across projects, grouped so what needs you is on top.

**Level:** composite
**Leads:** Mac
**Uses:** [Session row](../components/session-row.md), [Session triage](session-triage.md)

## Anatomy

Top to bottom:

1. **Top bar** — Search field, a filter menu (by project), Add Project, New Session (hold for more).
2. **Destinations** — Home, Inbox, Agents, Devices, Runtimes, Teammates (with an unread count), Issues (when Linear is connected).
3. **Needs you** — a section header "Needs you", then every session that needs you across the projects shown, scratch pads included. Each row's detail line names its project ("Scratch pad" for a scratch pad).
4. **Projects divider** — a section header "Projects", only when Needs you is shown.
5. **Project folders** — each a collapsible folder row with its project count, holding projects and nested folders.
6. **Top-level projects** — projects in no folder.
7. **Scratch pads** — a section header "Scratch pads" with a + button, then the pads.
8. **Archived** — a "3 archived" row opening the Archived screen.
9. **Bottom bar** — Settings, other destinations, Notifications (badged when unseen).

A **project** is its header (icon, name, warnings, ↓/↑ counts of its root checkout, branch) followed by its worktree sessions, split by [Session triage](session-triage.md): needs you, active, then the folded row.

## States

| State                            | What shows                                                                                            |
| -------------------------------- | ----------------------------------------------------------------------------------------------------- |
| No projects                      | "No projects yet"                                                                                     |
| Search or filter matches nothing | "Nothing matches"                                                                                     |
| Nothing needs you                | No Needs you section and no Projects divider; folders and projects start right after the destinations |
| A session needs you              | It is listed under Needs you **and** stays in its project, at the top of the project's sessions       |
| Project collapsed                | Only its header; its needs-you sessions still show under Needs you                                    |
| Folder collapsed                 | Only the folder row; its needs-you sessions still show under Needs you                                |
| Searching                        | Needs you and every project's matches, folded sessions included; empty folders hide; Archived hides   |
| Filtered to one project          | That project only; scratch pads hide                                                                  |
| No archived sessions             | No Archived row (unless the Archived screen is open)                                                  |
| No scratch pads                  | The Scratch pads header with its + still shows (hidden while searching)                               |

## Rules

- A session never disappears from its project because it needs you. Needs you is an extra view on top, not a move.
- The order of sections never changes; only empty optional ones (Needs you, Projects divider, Archived) are left out.
- The selected session highlights everywhere it's listed.
- Projects and folders can be reordered and nested by dragging; a project dropped on a folder goes in last.

## Interactions

| Action                      | Result                                                                                                                             |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Click a session             | Opens it                                                                                                                           |
| Click a project header      | Opens its root checkout                                                                                                            |
| ↑ / ↓ with the list focused | Steps through sessions in the order drawn; a session listed twice is visited once, at its Needs you row                            |
| Context menu on a session   | See [Session row](../components/session-row.md)                                                                                    |
| Context menu on a project   | New Session, Project Settings, Create Blueprint from Project, Open in New Tab, Color, Pull N commits (when behind), Remove Project |
| Context menu on a folder    | New Folder Inside, Color and Icon, Rename Folder, Delete Folder                                                                    |
| + on Scratch pads           | Creates a scratch pad and opens it                                                                                                 |

## Platform notes

- **iPad:** the sidebar is a system list. Needs you is a section with the same rows and captions, then a "Projects" section header before the folders and projects. The destinations sit above it as their own sections.

## Conformance

| Platform        | Status         | Notes                                                                                                                                        |
| --------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Mac             | Leads          |                                                                                                                                              |
| iPad            | Matches        | See platform note                                                                                                                            |
| Windows/Linux   | Drift          | No Needs you section or Projects divider (needs-you sessions only sort first inside their project); no Scratch pads section; no Archived row |
| iPhone, Android | Not applicable | No sidebar; a project screen lists its sessions as [Session triage](session-triage.md) describes                                             |
| Web             | Unverified     |                                                                                                                                              |

## Implementations

- Mac: `clients/apple/ArgusDesktop/Shell/Sidebar/` (`SidebarView.swift`, `ProjectSidebarSection.swift`, `SidebarTriage.swift`)
- iPad: `clients/apple/ArgusRemote/App/SessionSidebar.swift`
- Windows/Linux: `clients/android/desktop/src/main/kotlin/dev/houwert/argus/desktop/shell/` (`Sidebar.kt`, `SidebarProjects.kt`)
