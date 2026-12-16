import ArgusUI
import SwiftUI

/// `/`: Home, as on the Mac — which computer this is, plan limits, what needs
/// you, each project's activity, the agents worth jumping back into, and the
/// latest automation runs.
struct ProjectsView: View {
  @Environment(\.theme) private var theme
  @Environment(AppStore.self) private var app
  @Environment(HostStore.self) private var host
  @Environment(Router.self) private var router
  @Environment(TeammatesStore.self) private var teammates
  @Environment(\.stackPush) private var stackPush

  @State private var openingPad = false
  @State private var padToDelete: RemoteSession?
  @State private var projectToRemove: RemoteProject?
  @State private var folderPrompt: ProjectFolderPrompt?
  @State private var folderToDelete: RemoteProjectFolder?
  @State private var projectLook: ProjectLookTarget?
  @State private var triageSheet: SessionTriageSheet?
  @State private var width: CGFloat = 0

  /// As wide as the Mac's home column gets; past that the margins grow.
  private static let maxWidth: CGFloat = 960

  private static let recentAgentLimit = 5

  private var hostName: String { app.identity?.label ?? "Argus" }

  private func askAssistant(_ question: String) async {
    let opened: ArgusProtocol.OpenedAssistant?
    if let current = host.assistant {
      opened = current
    } else {
      opened = await host.openAssistant(surface: .home)
    }
    guard let opened else { return }
    await host.sendMessage(agentId: opened.agentId, message: question)
  }

  private var noProjects: Bool {
    !app.hosts.isEmpty && app.loaded && host.connection == .ready && host.projectsLoaded
      && host.projects.isEmpty && host.recentAgents.isEmpty
  }

  var body: some View {
    List {
      if app.loaded, app.hosts.isEmpty {
        EmptyView()
      } else {
        Section { ComputerSwitcher() }
        if !app.loaded || ((host.connection != .ready || !host.projectsLoaded) && host.projects.isEmpty) {
          Loading(label: "Connecting to \(hostName)")
            .listRowBackground(Color.clear)
        } else {
          // A device that may only look can't talk to the assistant.
          if host.hasControl {
            Section {
              AssistantAskBar {
                Telemetry.capture(.homeUsed(action: .assistant))
                router.assistantShown = true
              } onAsk: { question in
                router.assistantShown = true
                Task { await askAssistant(question) }
              }
            }
            .listRowSeparator(.hidden)
          }
          runnerUpdates
          planLimits
          HomeNeedsYouSection()
          HomeTeammateMessagesSection()
          projects
          recentAgents
          HomeRecentRunsSection()
          scratchPads
          archived
        }
      }
    }
    .emptyState(when: app.loaded && app.hosts.isEmpty) {
      EmptyState(
        icon: Icon.desktop,
        title: "No computers paired",
        body: "Pair with Argus on your Mac to drive its agents from here."
      ) {
        Btn(label: "Pair a computer", icon: Icon.plus, hugs: true) { router.push(.pair) }
      }
    }
    .listStyle(.plain)
    .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
    .contentMargins(.horizontal, width > Self.maxWidth + 80 ? (width - Self.maxWidth) / 2 : nil, for: .scrollContent)
    .navigationTitle("Home")
    .toolbar {
      if app.identity != nil {
        ToolbarItem(placement: .topBarTrailing) {
          Button {
            router.push(.search(query: ""))
          } label: {
            Label("Search", systemImage: Icon.search)
          }
        }
      }
      if host.hasControl, app.identity != nil {
        ToolbarItem(placement: .topBarTrailing) {
          Menu {
            Button {
              router.push(.newProject(blueprintId: nil))
            } label: {
              Label("New from Blueprint", systemImage: BlueprintSymbol.blueprint)
            }
            Button {
              router.push(.cloneRepository)
            } label: {
              Label("Clone Repository", systemImage: Icon.cloneRepository)
            }
            Divider()
            Button {
              folderPrompt = .create(host: Hosts.local, moving: nil)
            } label: {
              Label("New Folder", systemImage: "folder.badge.plus")
            }
          } label: {
            Label("New project", systemImage: BlueprintSymbol.newProject)
          }
        }
      }
      // The Mac sidebar's New Session, on the project last worked in.
      if host.hasControl, !host.projects.isEmpty {
        ToolbarItem(placement: .topBarTrailing) {
          Button {
            router.push(.newSession(repoRoot: nil))
            Telemetry.capture(.newSessionOpened(source: .home))
          } label: {
            Label("New session", systemImage: Icon.compose)
          }
        }
      }
    }
    .confirmationDialog(
      "Delete \(padToDelete?.displayName ?? "scratch pad")?",
      isPresented: Binding(
        get: { padToDelete != nil }, set: { if !$0 { padToDelete = nil } }),
      titleVisibility: .visible
    ) {
      Button("Delete", role: .destructive) {
        guard let pad = padToDelete else { return }
        Task { await host.deleteScratchPad(id: pad.id) }
      }
    } message: {
      Text("Its agents are stopped and every file in its folder is removed.")
    }
    .confirmationDialog(
      "Remove \(projectToRemove?.name ?? "project")?",
      isPresented: Binding(
        get: { projectToRemove != nil }, set: { if !$0 { projectToRemove = nil } }),
      titleVisibility: .visible
    ) {
      Button("Remove", role: .destructive) {
        guard let project = projectToRemove else { return }
        Task { await host.removeProject(repoRoot: project.repoRoot) }
      }
    } message: {
      Text("Its agents and terminals stop. The repository and its worktrees stay on \(hostName).")
    }
    .sessionTriageSheet($triageSheet)
    .projectFolderPrompt($folderPrompt)
    .deleteProjectFolderDialog($folderToDelete)
    .projectLookSheet($projectLook)
    .refreshable { await refresh() }
    .liveRefresh(enabled: app.identity != nil && host.connection == .ready) { await refresh() }
    .liveRefresh(enabled: app.identity != nil && host.connection == .ready, every: .seconds(60)) {
      await host.loadUsageLimits()
    }
    // Each card lists its project's sessions; agents come from the cross-project list.
    .task(id: host.projects.map(\.repoRoot)) {
      for project in host.projects where host.sessionsByRepo[project.repoRoot] == nil {
        await host.loadSessions(repoRoot: project.repoRoot)
      }
    }
    // For each card menu's Pull. Once per set of ready roots, not per card: List cells re-appear as it scrolls.
    .task(id: readyRootIds) {
      for id in readyRootIds { await host.loadGitStatus(sessionId: id) }
    }
  }

  private var readyRootIds: Set<String> {
    Set(host.sessionsByRepo.values.joined().filter { $0.kind == .projectRoot && $0.status == .ready && !$0.isUnavailable }.map(\.id))
  }

  @ViewBuilder
  private var runnerUpdates: some View {
    if host.runnerUpdates?.updates.isEmpty == false {
      Section {
        RunnerUpdatesNotice()
          .listRowInsets(EdgeInsets(top: 4, leading: 16, bottom: 4, trailing: 16))
          .listRowBackground(Color.clear)
          .listRowSeparator(.hidden)
      }
    }
  }

  @ViewBuilder
  private var planLimits: some View {
    if !UsageLimitsStrip.groups(host.usageLimits).isEmpty {
      Section {
        UsageLimitsStrip(limits: host.usageLimits)
          .padding(.vertical, 4)
      } header: {
        HomeSectionHeader(title: "Plan limits", action: ("View usage", { followHomeLink(.usage) { router.push(.usage) } }))
      }
    }
  }

  @ViewBuilder
  private var projects: some View {
    if host.projects.isEmpty {
      if noProjects {
        Section {
          MutedText("Open a repository in Argus on \(hostName) and it'll show up here, or start a new one from a blueprint.")
        } header: {
          projectsHeader
        }
      }
    } else {
      HomeProjectList(
        newSession: newSession(in:), present: { triageSheet = $0 }, remove: { projectToRemove = $0 },
        folderPrompt: $folderPrompt, folderToDelete: $folderToDelete, look: $projectLook
      ) {
        projectsHeader
      }
    }
  }

  private var projectsHeader: some View {
    HomeSectionHeader(title: "Projects")
  }

  /// Agents across every project: the ones still working, or waiting on you,
  /// before the merely recent. The full list is the Agents tab.
  @ViewBuilder
  private var recentAgents: some View {
    let recent = host.recentAgentsByActivity.prefix(Self.recentAgentLimit)

    if !recent.isEmpty {
      Section {
        ForEach(Array(recent)) { agent in
          NavigationLink(
            value: Route.agent(id: agent.agentId, label: Labels.agentName(agent))
          ) {
            AgentRow(
              name: Labels.agentName(agent),
              status: agent.status,
              attention: Labels.awaitingLabel(agent),
              meta: location(agent) ?? Labels.statusLabel(agent.status),
              project: agent.projectName, projectKey: host.repoRoot(ofAgent: agent))
          }
        }
      } header: {
        HomeSectionHeader(title: "Recent agents", action: ("See all", { followHomeLink(.agents) { router.show(.agents) } }))
      }
    }
  }

  /// One-off agents that belong to no project. Opening one lands in its chat.
  @ViewBuilder
  private var scratchPads: some View {
    if !host.scratchPads.isEmpty || host.hasControl {
      Section("Scratch pads") {
        ForEach(host.scratchPads.filter { !$0.isArchived }) { pad in
          Button {
            open { await host.scratchPadAgent(pad) }
          } label: {
            Label(pad.displayName ?? "Scratch pad", systemImage: Icon.scratchPad)
              .lineLimit(1)
          }
          .disabled(openingPad)
          .swipeActions {
            if host.hasControl {
              Button("Delete", systemImage: Icon.trash, role: .destructive) {
                padToDelete = pad
              }
            }
          }
        }
        if host.hasControl {
          Button("New scratch pad", systemImage: Icon.plus) {
            open { await host.createScratchPad() }
          }
          .disabled(openingPad)
        }
      }
    }
  }

  /// "3 archived", opening the Archived screen; nothing while none are.
  @ViewBuilder
  private var archived: some View {
    let count = host.archivedSessions.count
    if count > 0 {
      Section {
        NavigationLink(value: Route.archivedSessions) {
          Label("\(count) archived", systemImage: Icon.archive)
            .foregroundStyle(theme.textMuted)
        }
      }
    }
  }

  private func newSession(in project: RemoteProject) {
    router.push(.newSession(repoRoot: project.repoRoot))
    Telemetry.capture(.newSessionOpened(source: .projectRow))
  }

  private func open(_ agent: @escaping () async -> RemoteAgentStatus?) {
    openingPad = true
    Task {
      defer { openingPad = false }
      guard let agent = await agent() else { return }
      router.push(.agent(id: agent.agentId, label: Labels.agentName(agent)))
    }
  }

  /// Where the agent is working — the list spans projects, so "Argus · main"
  /// is what tells them apart.
  private func location(_ agent: RemoteAgentStatus) -> String? {
    [agent.projectName, agent.sessionLabel]
      .compactMap { $0 }
      .filter { !$0.isEmpty }
      .joined(separator: " · ")
      .nilIfEmpty
  }

  private func refresh() async {
    await host.refreshProjects()
    await host.loadRecentAgents()
    await host.loadScratchPads()
    // No live teammate events reach the phone, so Home polls for unread messages.
    await teammates.refresh()
  }
}

/// `/agents` on the phone: every agent on the computer.
struct AllAgentsView: View {
  @Environment(Router.self) private var router

  var body: some View {
    AgentsOverviewList { agent in
      router.push(.agent(id: agent.agentId, label: Labels.agentName(agent)))
    } menuUsed: { action in
      let tracked: TelemetryEvent.AgentsMenuAction =
        switch action {
        case .rename: .rename
        case .copyId: .copyId
        case .shutDown: .shutDown
        }
      Telemetry.capture(.agentsMenuUsed(action: tracked))
    }
    .navigationTitle("Agents")
  }
}

/// Home's projects: each folder (folded with a tap, renamed or deleted from its menu) with its
/// projects inset beneath, then the projects in none.
struct HomeProjectList<Header: View>: View {
  @Environment(\.theme) private var theme
  @Environment(HostStore.self) private var host
  @Environment(Router.self) private var router
  let newSession: (RemoteProject) -> Void
  let present: (SessionTriageSheet) -> Void
  let remove: (RemoteProject) -> Void
  @Binding var folderPrompt: ProjectFolderPrompt?
  @Binding var folderToDelete: RemoteProjectFolder?
  @Binding var look: ProjectLookTarget?
  /// Above the first row.
  @ViewBuilder let header: Header

  var body: some View {
    let layout = ProjectFolderLayout(projects: host.projects, folders: host.projectFolders)
    let rows = layout.rows { router.collapsedFolders.contains($0) }
    ForEach(rows) { row in
      switch row {
      case .folder(let group):
        Section {
          folderRow(group, open: !router.collapsedFolders.contains(group.id))
        } header: {
          if row.id == rows.first?.id { header }
        }
      case .project(let project, let depth):
        let first = depth == 0 && project.id == layout.loose.first?.id
        projectSection(
          project, indent: CGFloat(depth) * Self.indent, listHeader: layout.folders.isEmpty && first, foldersEnd: first)
      }
    }
  }

  /// Each folder level's inset.
  private static var indent: CGFloat { 16 }

  private func projectSection(
    _ project: RemoteProject, indent: CGFloat = 0, listHeader: Bool, foldersEnd: Bool = false
  ) -> some View {
    HomeProjectSection(
      project: project, newSession: { newSession(project) }, present: present, remove: { remove(project) },
      newFolder: { folderPrompt = .create(host: Hosts.local, moving: project.repoRoot) },
      editColor: host.canSetLook(of: project) ? { look = .project(project) } : nil, indent: indent,
      foldersEnd: foldersEnd
    ) {
      if listHeader { header }
    }
  }

  private func folderRow(_ group: ProjectFolderGroup, open: Bool) -> some View {
    Button {
      toggle(group.id, open: open)
    } label: {
      ProjectFolderRow(folder: group.folder, count: group.allProjects.count, open: open)
        .contentShape(.rect)
    }
    .buttonStyle(.argusPlain)
    // A project dropped on a folder goes in, last; a folder before, after or into it by where it's dropped.
    .projectFolderDragSource(group.folder, enabled: host.hasControl)
    .projectFolderHeaderDrop(
      group.folder, enabled: host.hasControl,
      allowsAfter: !open || (group.children.isEmpty && group.projects.isEmpty), lineOffset: -4)
    .projectFolderIntoHighlight(group.id, cornerRadius: 8)
    .padding(.leading, CGFloat(group.depth) * Self.indent)
    .contextMenu {
      ProjectFolderMenu(
        open: open, canEdit: host.hasControl, toggle: { toggle(group.id, open: open) },
        appearance: host.canSetLook(of: group.folder) ? { look = .folder(group.folder) } : nil,
        rename: { folderPrompt = .rename(group.folder) }, delete: { folderToDelete = group.folder },
        newFolderInside: ProjectFolderTree.canCreate(in: group.id, folders: host.projectFolders)
          ? { folderPrompt = .create(host: Hosts.local, moving: nil, parent: group.id) } : nil,
        moving: (group.folder, host.projectFolders))
    }
  }

  private func toggle(_ id: String, open: Bool) {
    withAnimation(.snappy) {
      if open { router.collapsedFolders.insert(id) } else { router.collapsedFolders.remove(id) }
    }
    Telemetry.capture(.projectFolderToggled(collapsed: open, source: .home))
  }
}
