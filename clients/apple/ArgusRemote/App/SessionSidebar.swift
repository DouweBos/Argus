import ArgusUI
import SwiftUI

/// The iPad sidebar, flat like the Mac's: the sections, then every project's
/// sessions as one row each. A session's agents are tabs on its own screen.
struct SessionSidebar: View {
  @Environment(\.theme) private var theme
  @Environment(AppStore.self) private var app
  @Environment(HostStore.self) private var host
  @Environment(Router.self) private var router
  @Environment(ProposalsStore.self) private var proposals
  @Environment(AutomationsStore.self) private var automations
  @Environment(TeammatesStore.self) private var teammates
  /// Off in a gallery story, to show the projects on the first screen.
  var showsSections = true
  @State private var triageSheet: SessionTriageSheet?
  @State private var folderPrompt: ProjectFolderPrompt?
  @State private var folderToDelete: RemoteProjectFolder?
  @State private var projectLook: ProjectLookTarget?

  var body: some View {
    List(selection: selection) {
      if showsSections {
        if !app.hosts.isEmpty {
          Section { ComputerSwitcher() }
        }
        Section {
          ForEach(AppSection.primary.filter { $0 != .issues || host.linearConnected }) { sectionRow($0) }
        }
        Section {
          ForEach(AppSection.secondary) { sectionRow($0) }
        }
      }

      let needsYou = host.projects.map { project in
        (project, SessionGroupTriage(host.sessionGroups(repoRoot: project.repoRoot)).needsYou)
      }.filter { !$0.1.isEmpty }
      if !needsYou.isEmpty {
        Section("Needs you") {
          ForEach(needsYou, id: \.0.repoRoot) { project, groups in
            items(groups, in: project, caption: project.name)
          }
        }
        // Its sessions stay in their project too; this header says where the projects start.
        Section("Projects") { EmptyView() }
      }

      let layout = ProjectFolderLayout(projects: host.projects, folders: host.projectFolders)
      ForEach(layout.rows { router.collapsedFolders.contains($0) }) { row in
        switch row {
        case .folder(let group):
          Section(isExpanded: folderExpansion(group.id)) {
            EmptyView()
          } header: {
            folderHeader(group, open: !router.collapsedFolders.contains(group.id))
          }
        case .project(let project, let depth):
          projectSection(project, depth: depth, foldersEnd: depth == 0 && project.id == layout.loose.first?.id)
        }
      }
      if !host.archivedSessions.isEmpty {
        Section {
          Button {
            router.open(.archivedSessions, in: .home)
          } label: {
            Label("\(host.archivedSessions.count) archived", systemImage: Icon.archive)
              .foregroundStyle(theme.textMuted)
          }
        }
      }
    }
    .sessionTriageSheet($triageSheet)
    .projectFolderPrompt($folderPrompt)
    .deleteProjectFolderDialog($folderToDelete)
    .projectLookSheet($projectLook)
    .listStyle(.sidebar)
    // The selection fill is the tint, under white labels: never the near-white muted accent.
    .tint(theme.tint)
    // `recentAgents` spans every project, so only the sessions cost a fetch.
    .task(id: host.projects.map(\.repoRoot)) {
      for project in host.projects { await host.loadSessions(repoRoot: project.repoRoot) }
    }
  }

  /// `foldersEnd` on the first top-level project, where a folder dropped on any of them lands.
  private func projectSection(_ project: RemoteProject, depth: Int, foldersEnd: Bool = false) -> some View {
    Section(isExpanded: expansion(project)) {
      let groups = host.sessionGroups(repoRoot: project.repoRoot)
      let triage = SessionGroupTriage(groups)
      if groups.isEmpty {
        Text("No sessions").font(.scaled(.footnote)).foregroundStyle(theme.textSecondary)
      }
      items(triage.needsYou + triage.active, in: project)
      if !triage.folded.isEmpty {
        foldToggle(project, triage: triage)
        if router.unfoldedProjects.contains(project.repoRoot) {
          items(triage.folded, in: project)
        }
      }
    } header: {
      header(project, foldersEnd: foldersEnd).padding(.leading, CGFloat(depth) * Self.indent)
    }
  }

  /// Each folder level's inset.
  private static let indent: CGFloat = 16

  /// A folder: its own disclosure folds everything beneath it.
  private func folderHeader(_ group: ProjectFolderGroup, open: Bool) -> some View {
    ProjectFolderRow(folder: group.folder, count: group.allProjects.count, open: open, showsChevron: false)
      // A project dropped on a folder goes in, last; a folder before, after or into it by where it's dropped.
      .projectFolderDragSource(group.folder, enabled: host.hasControl)
      .projectFolderHeaderDrop(
        group.folder, enabled: host.hasControl,
        allowsAfter: !open || (group.children.isEmpty && group.projects.isEmpty), lineOffset: -2)
      .projectFolderIntoHighlight(group.id, cornerRadius: 6)
      .padding(.leading, CGFloat(group.depth) * Self.indent)
      .contextMenu {
        ProjectFolderMenu(
          open: open, canEdit: host.hasControl, toggle: { folderExpansion(group.id).wrappedValue = !open },
          appearance: host.canSetLook(of: group.folder) ? { projectLook = .folder(group.folder) } : nil,
          rename: { folderPrompt = .rename(group.folder) }, delete: { folderToDelete = group.folder },
          newFolderInside: ProjectFolderTree.canCreate(in: group.id, folders: host.projectFolders)
            ? { folderPrompt = .create(host: Hosts.local, moving: nil, parent: group.id) } : nil,
          moving: (group.folder, host.projectFolders))
      }
  }

  private func folderExpansion(_ id: String) -> Binding<Bool> {
    Binding(
      get: { !router.collapsedFolders.contains(id) },
      set: { open in
        if open { router.collapsedFolders.remove(id) } else { router.collapsedFolders.insert(id) }
        Telemetry.capture(.projectFolderToggled(collapsed: !open, source: .sidebar))
      })
  }

  private func sectionRow(_ section: AppSection) -> some View {
    Label(section.title, systemImage: section.symbol)
      .badge(badge(for: section))
      .tag(SidebarItem.section(section))
  }

  private func badge(for section: AppSection) -> Int {
    switch section {
    case .inbox: proposals.items(runs: automations.runs, sessionIds: []).actionCount
    case .teammates: teammates.unread.count
    case .notifications: app.notifications.unseenCount
    default: 0
    }
  }

  private var allSessions: [RemoteSession] { host.sessionsByRepo.values.flatMap { $0 } }

  /// Session rows, a compare run's slots under its header, a stacked session under its parent.
  private func items(_ groups: [SessionGroup], in project: RemoteProject, caption: String? = nil) -> some View {
    SessionGroupRows(groups, all: allSessions) { group, placement in
      sessionItem(
        group, in: project,
        caption: placement.slot ? caption : [caption, placement.caption].compactMap { $0 }.joined(separator: " · ").nilIfEmpty,
        slot: placement.slot, indent: placement.indent, stacked: placement.stacked)
    } header: { run in
      // Not a selection: the sidebar selects sessions, so the run opens in the detail column.
      Button {
        router.open(.compareRun(groupId: run.id), in: .home)
      } label: {
        CompareRunHeaderRow(run: run, selected: router.detailStack.last == .compareRun(groupId: run.id))
      }
      .buttonStyle(.argusPlain)
    }
  }

  private func sessionItem(
    _ group: SessionGroup, in project: RemoteProject, caption: String? = nil, slot: Bool = false, indent: Int = 0,
    stacked: Bool = false
  ) -> some View {
    row(group, caption: caption, slot: slot, indent: indent, stacked: stacked)
      .tag(
        SidebarItem.session(
          id: group.id, label: group.label, repoRoot: project.repoRoot, projectName: project.name))
      .contextMenu {
        if let session = group.session {
          PullRequestWatchButton(session: session)
          SessionTriageMenu(session: session) { triageSheet = $0 }
        }
      }
  }

  /// "2 done · 1 snoozed", opening the project's folded sessions underneath.
  private func foldToggle(_ project: RemoteProject, triage: SessionGroupTriage) -> some View {
    let open = router.unfoldedProjects.contains(project.repoRoot)
    return Button {
      if open {
        router.unfoldedProjects.remove(project.repoRoot)
      } else {
        router.unfoldedProjects.insert(project.repoRoot)
      }
      Telemetry.capture(.sessionsFoldToggled(expanded: !open, done: triage.done.count, snoozed: triage.snoozed.count))
    } label: {
      Label(triage.foldedLabel, systemImage: open ? Icon.chevronDown : Icon.chevronRight)
        .font(.scaled(.footnote))
        .foregroundStyle(theme.textSecondary)
    }
    .accessibilityValue(open ? "Expanded" : "Collapsed")
  }

  @ViewBuilder
  private func row(
    _ group: SessionGroup, caption: String? = nil, slot: Bool = false, indent: Int = 0, stacked: Bool = false
  ) -> some View {
    if let session = group.session {
      SessionRow(
        session: session, agents: group.agents,
        selected: router.sidebarSelection == .session(id: group.id, label: "", repoRoot: "", projectName: ""),
        caption: caption, title: slot ? session.compareGroup.map(host.compareSlotTitle) : nil, indent: indent,
        stacked: stacked)
    } else {
      // Known only from its agents until the project's sessions load.
      Text(group.label).lineLimit(1).padding(.leading, 18)
    }
  }

  /// The project's badge and name, with a `+` for a new session as on the Mac's project header.
  private func header(_ project: RemoteProject, foldersEnd: Bool) -> some View {
    HStack(spacing: 6) {
      ProjectBadge(project.name, key: project.repoRoot)
      Text(project.name).lineLimit(1)
      if project.notificationsMuted == true { MutedGlyph(font: .scaled(.footnote)) }
      Spacer(minLength: 4)
      if host.hasControl {
        Button {
          router.push(.newSession(repoRoot: project.repoRoot))
          Telemetry.capture(.newSessionOpened(source: .sidebar))
        } label: {
          Label("New session in \(project.name)", systemImage: Icon.plus).labelStyle(.iconOnly)
        }
        .buttonStyle(.borderless)
      }
    }
    // Drag a header onto another to put the project just before it.
    .projectDragSource(project, enabled: host.hasControl)
    .projectDropBefore(project, enabled: host.hasControl, lineOffset: -2, foldersEnd: foldersEnd)
    .contextMenu {
      if host.hasControl {
        MoveToFolderMenu(project: project, folders: host.projectFolders) {
          folderPrompt = .create(host: Hosts.local, moving: project.repoRoot)
        }
        if host.canSetLook(of: project) {
          Button("Color", systemImage: "paintpalette") { projectLook = .project(project) }
        }
        ProjectMuteButton(project: project)
      }
    }
  }

  private var selection: Binding<SidebarItem?> {
    Binding(
      get: { router.sidebarSelection },
      set: { router.apply($0) })
  }

  private func expansion(_ project: RemoteProject) -> Binding<Bool> {
    Binding(
      get: { !router.collapsedProjects.contains(project.repoRoot) },
      set: { open in
        if open {
          router.collapsedProjects.remove(project.repoRoot)
          Task { await host.loadSessions(repoRoot: project.repoRoot) }
        } else {
          router.collapsedProjects.insert(project.repoRoot)
        }
        Telemetry.capture(.projectCollapseToggled(collapsed: !open, source: .sidebar))
      })
  }
}
