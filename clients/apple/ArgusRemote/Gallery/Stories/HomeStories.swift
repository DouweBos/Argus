#if DEBUG
  import ArgusCore
  import ArgusKit
  import ArgusUI
  import SwiftUI

  /// Home, every agent and a project's sessions, over the Mac's home fixtures.
  enum HomeStories {
    static var all: [GalleryStory] {
      [
        GalleryStory("home/loaded", fixtures: homeFixtures, setup: load) { ProjectsView() },
        // The project cards alone, below the fold in `home/loaded`.
        GalleryStory("home/projects", fixtures: homeFixtures, setup: load) { ProjectsStory() },
        GalleryStory("home/empty", fixtures: homeEmptyFixtures, setup: load) { ProjectsView() },
        // Paired to watch only: no ask bar, since the computer refuses the assistant's chat.
        GalleryStory("home/watch-only", fixtures: homeFixtures, setup: loadWatchOnly) { ProjectsView() },
        // react-native-client's icon above Argus's initials; the Mac's `projects/icons`.
        GalleryStory("projects/icons", fixtures: iconFixtures, setup: load) { ProjectsStory() },
        // Two folders, Device tools folded, then the projects in none; the Mac's `projects/folders`.
        GalleryStory("projects/folders", fixtures: folderFixtures, setup: loadFolders) { ProjectsStory() },
        GalleryStory("projects/folders/ipad", chrome: false, fixtures: folderFixtures, setup: loadFolders) {
          HStack(spacing: 0) {
            SessionSidebar(showsSections: false).frame(width: 320)
            Spacer(minLength: 0)
          }
        },
        // Device tools dragged over Clients' row: the line above Clients; the Mac's `projects/reorder-folder`.
        GalleryStory("projects/reorder-folder", fixtures: folderFixtures, setup: loadFolders) {
          ProjectsStory().environment(
            \.projectDrag,
            ProjectDrag(
              draggedFolder: GalleryFixtures.toolsFolderId, hovering: .beforeFolder(GalleryFixtures.clientsFolderId)))
        },
        // Clients ⊃ Apple ⊃ Watch and TV (folded), then Device tools (folded); the Mac's `projects/nested-folders`.
        GalleryStory("projects/nested-folders", fixtures: nestedFixtures, setup: loadNested) { ProjectsStory() },
        GalleryStory("projects/nested-folders/ipad", chrome: false, fixtures: nestedFixtures, setup: loadNested) {
          HStack(spacing: 0) {
            SessionSidebar(showsSections: false).frame(width: 320)
            Spacer(minLength: 0)
          }
        },
        // Device tools dragged onto Apple's row: Apple lit up, as it goes inside.
        GalleryStory("projects/nested-folders-drag", fixtures: nestedFixtures, setup: loadNested) {
          ProjectsStory().environment(
            \.projectDrag,
            ProjectDrag(draggedFolder: GalleryFixtures.toolsFolderId, hovering: .folder(GalleryFixtures.appleFolderId)))
        },
        // The folder look and project colour pickers, as their sheet shows them.
        GalleryStory("projects/look-picker", screen: false, chrome: false, fixtures: folderFixtures, setup: loadFolders) { LookPickerStory() },
        GalleryStory("search/results", fixtures: searchFixtures, setup: loadSearch) { SearchView(query: "fix") },
        GalleryStory("search/empty", fixtures: searchFixtures, setup: loadSearch) { SearchView() },
        accountRemoved,
        // Claude Code and Codex behind, at the top of Home.
        GalleryStory(
          "runner-updates/home", fixtures: homeFixtures.merging(GalleryFixtures.runnerUpdates) { $1 },
          setup: { stage in
            await load(stage)
            await stage.host.loadRunnerUpdates()
          }
        ) { ProjectsView() },
        GalleryStory("runner-updates/states") {
          ScrollView { RunnerUpdatesStatesStory().padding(16) }
        },
        GalleryStory("agents/overview", fixtures: homeFixtures, setup: load) { AllAgentsView() },
        GalleryStory("sessions/sidebar", fixtures: homeFixtures, setup: load) {
          ProjectView(repoRoot: GalleryFixtures.argusRoot, name: "Argus")
        },
        // The iPad's sidebar, at the width a split view gives it, against the Mac's `sessions/sidebar`.
        GalleryStory("sessions/sidebar/ipad", chrome: false, fixtures: homeFixtures, setup: load) {
          HStack(spacing: 0) {
            SessionSidebar().frame(width: 320)
            Spacer(minLength: 0)
          }
        },
        GalleryStory("sessions/agent-tabs", screen: false, chrome: false) { AgentTabsStory() },
        GalleryStory("sessions/snooze-sheet", fixtures: homeFixtures, setup: load) {
          NavigationStack { SnoozeUntilForm(session: GalleryFixtures.argusSession("s-long")) }
        },
        GalleryStory("sessions/archived", fixtures: homeFixtures, setup: load) { ArchivedSessionsScreen() },
        GalleryStory("sessions/note-sheet", fixtures: homeFixtures, setup: load) {
          NavigationStack { SessionNoteForm(session: GalleryFixtures.argusSession("s-long")) }
        },
        setup("sessions/setup/progress", "s-setup"),
        setup("sessions/setup/failed", "s-failed"),
        setup("sessions/delete/teardown", "s-teardown"),
        setup("sessions/delete/teardown-failed", "s-teardown-failed"),
        setup("sessions/paused", "s-paused"),
        setup("sessions/paused/resuming", "s-resuming"),
        GalleryStory("sessions/paused/details", fixtures: homeFixtures, setup: load) {
          SessionDetailsView(
            session: GalleryFixtures.argusSession("s-paused"), agentId: nil, open: { _ in }, newAgent: {},
            deleted: {})
        },
        GalleryStory("sessions/paused/refused", fixtures: homeFixtures, setup: load) {
          Screen {
            Text(
              PauseRefusalText.message(
                PauseRefusalNotice(
                  sessionName: "Release notes generator",
                  messages: ["2 files have uncommitted changes", "1 commit isn't pushed yet"])))
          }
        },
        GalleryStory("sessions/stack/context-card", fixtures: homeFixtures, setup: load) {
          Screen {
            StackCard(sessionId: "s-stack-2", onNewSessionOnTop: {}, onChanged: {})
          }
        },
        GalleryStory("sessions/stack/new-sheet", fixtures: homeFixtures, setup: load) {
          StackedSessionSheet(parent: GalleryFixtures.argusSession("s-stack-2")) { _ in }
        },
        GalleryStory("sessions/context-card", fixtures: homeFixtures, setup: load) {
          SessionDetailsView(
            session: GalleryFixtures.argusSession("s-long"), agentId: "a-perm", open: { _ in }, newAgent: {},
            deleted: {})
        },
        // Three repositories: Argus clean, react-native-client three commits ahead, conductor in conflict.
        GalleryStory(
          "sessions/context-card-cross-project",
          fixtures: GalleryFixtures.crossProjectCard.merging(GalleryFixtures.teammatesList) { $1 },
          setup: { stage in
            await load(stage)
            for id in [GalleryFixtures.crossProjectCardSession, "xp-card-rn", "xp-card-conductor"] {
              await stage.host.loadGitStatus(sessionId: id)
            }
          }
        ) {
          SessionDetailsView(
            session: GalleryFixtures.crossProjectCardPrimary, agentId: nil, open: { _ in }, newAgent: {},
            deleted: {})
        },
        // The details sheet's session usage row, below the fold in `sessions/context-card`.
        GalleryStory("sessions/context-card-usage-limits", fixtures: homeFixtures, setup: load) {
          UsageLimitsSectionStory()
        },
      ]
    }

    private struct ProjectsStory: View {
      @Environment(HostStore.self) private var host

      var body: some View {
        List {
          HomeProjectList(
            newSession: { _ in }, present: { _ in }, remove: { _ in }, folderPrompt: .constant(nil),
            folderToDelete: .constant(nil), look: .constant(nil)
          ) {
            Text("Projects")
          }
        }
        .listStyle(.plain)
        .navigationTitle("Home")
      }
    }

    /// A session's tab pills, scrolled as they are on a phone and wrapped to show them all.
    private struct AgentTabsStory: View {
      private let agents = GalleryFixtures.agentTabs

      var body: some View {
        VStack(alignment: .leading, spacing: 12) {
          bar(Array(agents.prefix(3)), selection: "a-tab-paused")
          bar(Array(agents.suffix(2)), selection: "a-tab-pin")
        }
        .padding(16)
      }

      private func bar(_ shown: [RemoteAgentStatus], selection: String) -> some View {
        ScrollView(.horizontal, showsIndicators: false) {
          PillTabBar(
            tabs: shown.map { agent in
              PillTab(
                id: agent.agentId, title: Labels.agentName(agent, among: agents), symbol: agent.tabSymbol,
                indicator: agent.awaiting != nil)
            },
            selection: selection, compact: true
          ) { _ in }
        }
      }
    }

    private struct UsageLimitsSectionStory: View {
      @Environment(HostStore.self) private var host

      var body: some View {
        List {
          if let window = UsageLimitFormat.sessionWindow(host.usageLimits, runner: nil, accountId: "work") {
            Section { SessionUsageRow(window: window) }
          }
        }
      }
    }

    /// A session's screen while its worktree is set up, or after that failed.
    private static func setup(_ id: String, _ session: String) -> GalleryStory {
      GalleryStory(id, fixtures: homeFixtures, setup: load) {
        SessionView(sessionId: session, label: "Session", repoRoot: GalleryFixtures.argusRoot)
      }
    }

    /// Home under the app-wide notice that another device removed this phone from the account.
    private static var accountRemoved: GalleryStory {
      GalleryStory(
        "home/account-removed", fixtures: homeFixtures,
        setup: { stage in
          await load(stage)
          stage.app.account.galleryFill(GalleryAccount(phase: .signedOut, selfKind: "ios", removed: true))
        }
      ) {
        ProjectsView().safeAreaInset(edge: .top, spacing: 0) { AccountRemovedNotice() }
      }
    }

    /// Home's fixtures plus teammates with unread messages, for Home's section and the Automations badge.
    private static var homeFixtures: [String: String] {
      GalleryFixtures.home.merging(GalleryFixtures.teammatesList) { $1 }
    }

    private static var homeEmptyFixtures: [String: String] {
      GalleryFixtures.homeEmpty.merging([
        ArgusProtocol.Methods.TeammatesList.name: GalleryJSON.encode(["teammates": [String]()])
      ]) { $1 }
    }

    private static var searchFixtures: [String: String] {
      homeFixtures.merging(GalleryFixtures.teammates()) { $1 }
    }

    @MainActor static func loadSearch(_ stage: GalleryStage) async { await load(stage) }

    private static var iconFixtures: [String: String] {
      GalleryFixtures.homeIcons.merging(GalleryFixtures.teammatesList) { $1 }
    }

    private static var folderFixtures: [String: String] {
      GalleryFixtures.homeFolders.merging(GalleryFixtures.teammatesList) { $1 }
    }

    private static var nestedFixtures: [String: String] {
      GalleryFixtures.homeNestedFolders.merging(GalleryFixtures.teammatesList) { $1 }
    }

    @MainActor static func loadNested(_ stage: GalleryStage) async {
      stage.router.collapsedFolders = [GalleryFixtures.tvFolderId, GalleryFixtures.toolsFolderId]
      await load(stage)
    }

    @MainActor static func loadFolders(_ stage: GalleryStage) async {
      stage.router.collapsedFolders = [GalleryFixtures.toolsFolderId]
      await load(stage)
    }

    @MainActor static func load(_ stage: GalleryStage) async {
      let computer = DeviceIdentity(
        deviceId: "mac", devPrivB64: "", devPubB64: "", desktopPubB64: "", url: "ws://studio.local:7777",
        capabilities: ["monitor", "control"], hostName: "Mac Studio")
      stage.app.pairedHosts = [computer]
      stage.app.identity = computer
      stage.app.activeHostId = computer.deviceId
      stage.app.loaded = true
      await GalleryFixtures.loadHome(stage.host)
      await stage.automations.refresh()
      await stage.proposals.refresh()
      await stage.teammates.refresh()
    }

    @MainActor static func loadWatchOnly(_ stage: GalleryStage) async {
      await load(stage)
      stage.host.capabilities = ["monitor"]
    }

    /// The Clients folder's colour and icon, then Argus's picked colour: the pickers both menus open.
    private struct LookPickerStory: View {
      @Environment(HostStore.self) private var host
      @Environment(\.theme) private var theme

      var body: some View {
        VStack(alignment: .leading, spacing: 24) {
          if let folder = host.projectFolders.first { ProjectFolderLookEditor(folder: folder) }
          if let project = host.projects.first(where: { $0.name == "Argus" }) { ProjectColorEditor(project: project) }
          if let project = host.projects.first(where: { $0.name == "luma" }) { ProjectColorEditor(project: project) }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .topLeading)
        .background(theme.surface)
      }
    }
  }
#endif
