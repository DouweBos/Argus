# Sidebar

The desktop window's left panel: search and quick actions, the main destinations, then every session across projects, grouped so what needs you is on top.

**Level:** composite<br>
**Leads:** Mac<br>
**Uses:** [Session row](../components/session-row.md), [Session triage](session-triage.md), [Scratch pads](scratch-pads.md)

## Anatomy

Status: observed

Top to bottom:

1. **Top bar** — Search field, a filter menu (by project), Add Project, New Session (hold for more).
2. **Destinations** — Home, Inbox, Agents, Devices, Runtimes, Teammates (with an unread count), Issues (when Linear is connected).
3. **Needs you** — a section header "Needs you", then every session that needs you across the projects shown, scratch pads included. Each row's detail line names its project ("Scratch pad" for a scratch pad).
4. **Projects divider** — a section header "Projects", only when Needs you is shown.
5. **Project folders** — each a collapsible folder row with its project count, holding projects and nested folders.
6. **Top-level projects** — projects in no folder.
7. **Scratch pads** — a section header "Scratch pads" with a + button, then the pads; see [Scratch pads](scratch-pads.md).
8. **Archived** — a "3 archived" row opening the Archived screen.
9. **Bottom bar** — Settings, other destinations, Notifications (badged when unseen).

A **project** is its header (icon, name, warnings, ↓/↑ counts of its root checkout, branch) followed by its worktree sessions, split by [Session triage](session-triage.md): needs you, active, then the folded row.

## States

Status: observed

| State                            | What shows                                                                                                                            |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| No projects                      | "No projects yet"                                                                                                                     |
| Search or filter matches nothing | "Nothing matches"                                                                                                                     |
| Nothing needs you                | No Needs you section and no Projects divider; folders and projects start right after the destinations                                 |
| A session needs you              | It is listed under Needs you **and** stays in its project, at the top of the project's sessions (confirmed by @DouweBos in f35fb503f) |
| Project collapsed                | Only its header; its needs-you sessions still show under Needs you                                                                    |
| Folder collapsed                 | Only the folder row; its needs-you sessions still show under Needs you                                                                |
| Searching                        | Needs you and every project's matches, folded sessions included; empty folders hide; Archived hides                                   |
| Filtered to one project          | That project only; scratch pads hide                                                                                                  |
| No archived sessions             | No Archived row (unless the Archived screen is open)                                                                                  |
| No scratch pads                  | The Scratch pads header with its + still shows (hidden while searching)                                                               |

## Rules

Status: observed

- [Mac] [iPad] Given a session that needs you, when the sidebar shows, then it is listed under Needs you with its project's name and also stays in its project, at the top of its sessions. story `sessions/sidebar`, story `sessions/sidebar/ipad` (confirmed by @DouweBos in f35fb503f)
- [Mac] [iPad] Given at least one session needs you, when the sidebar shows, then a "Projects" section header sits between Needs you and the first folder or project. story `sessions/sidebar`, story `sessions/sidebar/ipad` (confirmed by @DouweBos in f35fb503f)
- [Mac] [iPad] Given nothing needs you, when the sidebar shows, then there is neither a Needs you section nor a Projects divider. no coverage: every sidebar story has a session that needs you
- [Mac] Given a scratch pad that needs you, when the sidebar shows, then it is listed under Needs you captioned "Scratch pad" and also stays under Scratch pads. no coverage: the sidebar fixtures have no scratch pad that needs you
- [Mac] [iPad] Given projects in folders and nested folders, when the sidebar shows, then folders come first, each with its project count, then the projects in no folder. story `projects/folders`, story `projects/nested-folders`, story `projects/nested-folders/ipad`
- [Mac] Given archived sessions, when the sidebar shows, then an "N archived" row sits at the bottom of the list. no coverage: the sidebar fixtures have no archived session

## Interactions

Status: observed

- [Mac] Given the list is focused, when the user presses ↑ or ↓, then the selection steps through the sessions in the order drawn, visiting a session listed twice once, at its Needs you row. no coverage: keyboard steps aren't tested
- [Mac] [iPad] Given a project or folder being dragged, when it is dropped on a folder, then it goes in last; dropped between top-level projects, it goes there. story `projects/reorder`, story `projects/reorder-folder`, story `projects/nested-folders-drag`
- [Mac] Given any project header, when the user opens its context menu, then it offers New Session, Project Settings, Create Blueprint from Project, Open in New Tab, Color, Pull N commits (when behind) and Remove Project. no coverage: menus aren't rendered in the gallery
- [Mac] Given any folder row, when the user opens its context menu, then it offers New Folder Inside, Color and Icon, Rename Folder and Delete Folder. no coverage: menus aren't rendered in the gallery
- [Mac] Given the Scratch pads header, when the user clicks its +, then a new scratch pad is created and opened. no coverage: creating a pad isn't tested

## Platform notes

Status: observed

- **iPad:** the sidebar is a system list. Needs you is a section with the same rows and captions, then a "Projects" section header before the folders and projects. The destinations sit above it as their own sections.

## Conformance

Status: observed

| Platform      | Status         | Notes                                                                                                                                        |
| ------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Mac           | Leads          |                                                                                                                                              |
| iPad          | Drift          | No Scratch pads section; otherwise see the platform note                                                                                     |
| Windows/Linux | Drift          | No Needs you section or Projects divider (needs-you sessions only sort first inside their project); no Scratch pads section; no Archived row |
| iPhone        | Not applicable | No sidebar; a project screen lists its sessions as [Session triage](session-triage.md) describes                                             |
| Android       | Not applicable | No sidebar; a project screen lists its sessions as [Session triage](session-triage.md) describes                                             |
| Web           | Unverified     |                                                                                                                                              |

## Open questions

- Should the iPad sidebar also list scratch pads and their needs-you rows like the Mac (see [Scratch pads](scratch-pads.md))? Owner: @DouweBos

## Implementations

- Mac: `clients/apple/ArgusDesktop/Shell/Sidebar/` (`SidebarView.swift`, `ProjectSidebarSection.swift`, `SidebarTriage.swift`)
- iPad: `clients/apple/ArgusRemote/App/SessionSidebar.swift`
- Windows/Linux: `clients/android/desktop/src/main/kotlin/dev/houwert/argus/desktop/shell/` (`Sidebar.kt`, `SidebarProjects.kt`)
