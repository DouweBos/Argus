#if DEBUG
  import ArgusCore
  import ArgusKit
  import ArgusUI
  import SwiftUI

  /// Home, the agents overview and the sidebar's projects, over a dozen projects.
  enum HomeStories {
    static var all: [GalleryStory] {
      [
        GalleryStory(
          "home/loaded", size: CGSize(width: 1100, height: 1300), chrome: true, fixtures: withTeammates,
          setup: load
        ) { HomeScreen() },
        GalleryStory(
          "home/empty", size: CGSize(width: 1100, height: 700), chrome: true, fixtures: GalleryFixtures.homeEmpty,
          setup: load
        ) { HomeScreen() },
        accountRemoved,
        GalleryStory(
          "agents/overview", size: CGSize(width: 1100, height: 480), chrome: true, fixtures: GalleryFixtures.home,
          setup: load
        ) { AgentsOverview() },
        GalleryStory(
          "sessions/sidebar", size: CGSize(width: 280, height: 1000), fixtures: withTeammates, setup: load
        ) { SidebarView() },
        // Claude Code and Codex behind, in the card above the sidebar's foot.
        GalleryStory(
          "runner-updates/sidebar", size: CGSize(width: 280, height: 1000),
          fixtures: withTeammates.merging(GalleryFixtures.runnerUpdates) { $1 },
          setup: { stage in
            await load(stage)
            await stage.host.loadRunnerUpdates()
          }
        ) { SidebarView() },
        GalleryStory("runner-updates/states", size: CGSize(width: 264, height: 1240)) {
          RunnerUpdatesStatesStory().padding(8).frame(maxHeight: .infinity, alignment: .top)
        },
        // react-native-client, Maestro and luma with the icons their computer found; Argus and the rest initials.
        GalleryStory(
          "projects/icons", size: CGSize(width: 280, height: 1000),
          fixtures: GalleryFixtures.homeIcons.merging(GalleryFixtures.teammatesList) { $1 }, setup: load
        ) { SidebarView() },
        // The Usage button's session-limits card pinned above the sidebar's foot, pace ticks on: a Max and a Team account.
        GalleryStory(
          "sessions/sidebar/pinned-usage", size: CGSize(width: 280, height: 0),
          fixtures: GalleryFixtures.home.merging(GalleryFixtures.usageTwoAccounts) { $1 },
          setup: { await $0.host.loadUsageLimits() }
        ) { PinnedUsageStory() },
        // Two folders, Device tools folded, then the projects in none.
        GalleryStory(
          "projects/folders", size: CGSize(width: 280, height: 1000),
          fixtures: GalleryFixtures.homeFolders.merging(GalleryFixtures.teammatesList) { $1 }, setup: load
        ) {
          SidebarView(
            folderCollapse: SidebarCollapse(key: "gallery.sidebar.folders", seed: [GalleryFixtures.toolsFolderId]))
        },
        // Argus dragged over apple-client's header, in Clients: the line where it lands.
        reorder("projects/reorder", hovering: .before(GalleryFixtures.root("apple-client"))),
        // A foldered project dragged between the top-level ones, both folders folded: last at the top level.
        reorder(
          "projects/reorder-end", dragging: "conductor", hovering: .topLevel,
          folded: [GalleryFixtures.toolsFolderId, GalleryFixtures.clientsFolderId], height: 1500),
        // Device tools dragged over Clients' header, both folded: the line above Clients.
        reorder(
          "projects/reorder-folder", draggingFolder: GalleryFixtures.toolsFolderId,
          hovering: .beforeFolder(GalleryFixtures.clientsFolderId),
          folded: [GalleryFixtures.toolsFolderId, GalleryFixtures.clientsFolderId], height: 1500),
        // Clients ⊃ Apple ⊃ Watch and TV (folded), then Device tools (folded): each level indented.
        reorder(
          "projects/nested-folders", dragging: nil, hovering: nil, folded: nestedFolded,
          fixtures: GalleryFixtures.homeNestedFolders),
        // Device tools dragged onto Apple's header: Apple lit up, as it goes inside.
        reorder(
          "projects/nested-folders-drag", draggingFolder: GalleryFixtures.toolsFolderId,
          hovering: .folder(GalleryFixtures.appleFolderId), folded: nestedFolded,
          fixtures: GalleryFixtures.homeNestedFolders),
        // Clients dragged onto the top-level projects: last of the folders, the line just above them.
        reorder(
          "projects/reorder-folder-end", draggingFolder: GalleryFixtures.clientsFolderId, hovering: .topLevel,
          folded: [GalleryFixtures.toolsFolderId, GalleryFixtures.clientsFolderId], height: 1500),
        // The folder look and project colour pickers, as their popovers show them.
        GalleryStory(
          "projects/look-picker", size: CGSize(width: 292, height: 0),
          fixtures: GalleryFixtures.homeFolders, setup: load
        ) { LookPickerStory() },
        GalleryStory(
          "sessions/snooze-sheet", size: CGSize(width: 340, height: 440), fixtures: GalleryFixtures.home, setup: load
        ) {
          NavigationStack { SnoozeUntilForm(session: GalleryFixtures.argusSession("s-long")) }
        },
        GalleryStory(
          "sessions/archived", size: CGSize(width: 900, height: 600), chrome: true, fixtures: GalleryFixtures.home,
          setup: load
        ) { ArchivedSessionsScreen() },
        GalleryStory(
          "sessions/note-sheet", size: CGSize(width: 340, height: 220), fixtures: GalleryFixtures.home, setup: load
        ) {
          NavigationStack { SessionNoteForm(session: GalleryFixtures.argusSession("s-long")) }
        },
        setup("sessions/setup/progress", "s-setup"),
        setup("sessions/setup/failed", "s-failed"),
        setup("sessions/delete/teardown", "s-teardown"),
        setup("sessions/delete/teardown-failed", "s-teardown-failed"),
        paused("sessions/paused", "s-paused"),
        paused("sessions/paused/resuming", "s-resuming"),
        paused("sessions/paused/failed", "s-pause-failed"),
        GalleryStory(
          "sessions/context-card", size: CGSize(width: 900, height: 700), fixtures: GalleryFixtures.home,
          setup: load
        ) {
          Color.clear.sessionContextCard(GalleryFixtures.argusSession("s-long"), panel: .agents)
        },
        // The agent in front's plan limits, under its MCP row.
        GalleryStory(
          "sessions/context-card-usage-limits", size: CGSize(width: 900, height: 900), fixtures: GalleryFixtures.home,
          setup: { stage in
            await load(stage)
            stage.model.navigate(.session(id: "s-long", agentId: "a-perm"))
          }
        ) {
          Color.clear.sessionContextCard(GalleryFixtures.argusSession("s-long"), panel: .agents)
        },
        GalleryStory(
          "sessions/context-card-setup-pending", size: CGSize(width: 900, height: 700),
          fixtures: GalleryFixtures.home, setup: load
        ) {
          Color.clear.sessionContextCard(
            GalleryFixtures.argusSession("s-long", overrides: ["setup_pending": true]), panel: .agents)
        },
        // Three repositories: Argus clean, react-native-client three commits ahead, conductor in conflict.
        GalleryStory(
          "sessions/context-card-cross-project", size: CGSize(width: 900, height: 820),
          fixtures: GalleryFixtures.crossProjectCard, setup: load
        ) {
          Color.clear.sessionContextCard(GalleryFixtures.crossProjectCardPrimary, panel: .agents)
        },
        GalleryStory(
          "sessions/stack/context-card", size: CGSize(width: 900, height: 760), fixtures: GalleryFixtures.home,
          setup: load
        ) {
          Color.clear.sessionContextCard(GalleryFixtures.argusSession("s-stack-2"), panel: .agents)
        },
        // The branch stack the checkout belongs to: four layers in one session, the third checked out.
        GalleryStory(
          "sessions/branch-stack/context-card", size: CGSize(width: 900, height: 760), fixtures: GalleryFixtures.home,
          setup: load
        ) {
          Color.clear.sessionContextCard(
            GalleryFixtures.argusSession("s-pr", overrides: ["branch": GalleryGit.branch]), panel: .agents)
        },
        GalleryStory(
          "sessions/stack/new-sheet", size: CGSize(width: 480, height: 420), fixtures: GalleryFixtures.home, setup: load
        ) {
          NewSessionSheet(project: GalleryFixtures.argusProject, parent: GalleryFixtures.argusSession("s-stack-2")) { _ in }
        },
        // Mac only: the phone starts a session from its composer, and deletes through a confirmation dialog.
        GalleryStory(
          "sessions/new-sheet", size: CGSize(width: 480, height: 560), fixtures: GalleryFixtures.home, setup: load
        ) {
          NewSessionSheet(project: GalleryFixtures.argusProject) { _ in }
        },
        GalleryStory(
          "sessions/start-from-issue", size: CGSize(width: 480, height: 640),
          fixtures: GalleryFixtures.homeWithLinear, setup: load
        ) {
          NewSessionSheet(project: GalleryFixtures.argusProject, issues: [.linear(GalleryFixtures.linearIssue), .github(GalleryFixtures.githubIssue)]) { _ in }
        },
        GalleryStory(
          "sessions/issue-picker-github", size: CGSize(width: 480, height: 480),
          fixtures: GalleryFixtures.homeWithLinear, setup: { await GalleryFixtures.loadIssueSources($0.host) }
        ) {
          IssuePickerSheet(
            selection: .constant([.github(GalleryFixtures.githubIssue)]), repoRoot: GalleryFixtures.argusRoot,
            source: .github)
        },
        GalleryStory(
          "sessions/delete-sheet", size: CGSize(width: 420, height: 0), fixtures: GalleryFixtures.home, setup: load
        ) {
          DeleteSessionSheet(session: GalleryFixtures.argusSession("s-long")) {}
        },
        GalleryStory(
          "sessions/delete-scratch-pad-sheet", size: CGSize(width: 420, height: 0), fixtures: GalleryFixtures.home,
          setup: load
        ) {
          DeleteSessionSheet(
            session: GalleryFixtures.argusSession(
              "s-long", overrides: ["kind": "scratch_pad", "display_name": "Scratch pad 3"])) {}
        },
        // Mac only: installers and sign-in run in a terminal on this Mac, which the phone can't drive.
        runnerSetup("runners/setup-installing", installed: false, phase: .running(terminalId: "gallery-setup")),
        runnerSetup("runners/setup-sign-in", installed: true, phase: .finished(terminalId: "gallery-setup", exitCode: 0)),
        runnerSetup("runners/setup-failed", installed: false, phase: .finished(terminalId: "gallery-setup", exitCode: 1)),
        runnerSetup(
          "runners/setup-page", runner: "Antigravity", setup: .init(installUrl: "https://antigravity.google", loginCommand: "agy acp --login"),
          installed: false, phase: .openedPage(url: "https://antigravity.google")),
      ]
    }

    /// The runner setup sheet at one point of Install → Sign in.
    private static func runnerSetup(
      _ id: String, runner: String = "Gemini CLI",
      setup: RemoteRunner.Setup = .init(installCommand: "npm install -g @google/gemini-cli", loginCommand: "gemini"),
      installed: Bool, phase: RunnerSetupFlow.Phase
    ) -> GalleryStory {
      GalleryStory(id, size: CGSize(width: 640, height: 480), fixtures: GalleryFixtures.home) {
        let model = RunnerSetupModel()
        var flow = RunnerSetupFlow(runnerId: "gemini", displayName: runner, setup: setup, installed: installed)
        flow.icon = GalleryFixtures.runnerIcon("gemini").map(RunnerMark.init)
        flow.step = .install
        flow.phase = phase
        model.flow = flow
        return RunnerSetupSheet(setup: model)
      }
    }

    /// A session's pane while its worktree is set up, or after that failed.
    private static func setup(_ id: String, _ session: String) -> GalleryStory {
      GalleryStory(id, size: CGSize(width: 900, height: 480), fixtures: GalleryFixtures.home, setup: load) {
        let session = GalleryFixtures.argusSession(session)
        SessionSetupView(session: session, progress: session.progress)
      }
    }

    /// A paused session's agents panel: the card leading it, Resume on it, the context card beside.
    private static func paused(_ id: String, _ session: String) -> GalleryStory {
      GalleryStory(id, size: CGSize(width: 900, height: 420), fixtures: GalleryFixtures.home, setup: load) {
        let session = GalleryFixtures.argusSession(session)
        VStack {
          PausedSessionCard(session: session).frame(maxWidth: 560)
          Spacer()
        }
        .padding(.top, 48)
        .padding(.horizontal, 16)
        .padding(.trailing, SessionContextCardOverlay.reserve)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .sessionContextCard(session, panel: .agents)
      }
    }

    /// Home under the main window's notice that another device removed this Mac from the account.
    private static var accountRemoved: GalleryStory {
      GalleryStory(
        "home/account-removed", size: CGSize(width: 1100, height: 700), chrome: true, fixtures: GalleryFixtures.home,
        setup: { stage in
          await load(stage)
          stage.model.account.galleryFill(GalleryAccount(phase: .signedOut, selfKind: "mac", removed: true))
        }
      ) {
        VStack(spacing: 0) {
          AccountRemovedNotice()
          HomeScreen()
        }
      }
    }

    private static let nestedFolded: Set<String> = [GalleryFixtures.tvFolderId, GalleryFixtures.toolsFolderId]

    /// Two teammates with unread messages, for the sidebar badge and home's section.
    private static var withTeammates: [String: String] {
      GalleryFixtures.home.merging(GalleryFixtures.teammatesList) { $1 }
    }

    /// The folders story mid-drag, the project `dragging` (or folder `draggingFolder`) over `hovering`.
    private static func reorder(
      _ id: String, dragging: String? = "Argus", draggingFolder: String? = nil, hovering: ProjectDrag.Spot?,
      folded: Set<String> = [GalleryFixtures.toolsFolderId], height: CGFloat = 1000,
      fixtures: [String: String] = GalleryFixtures.homeFolders
    ) -> GalleryStory {
      GalleryStory(
        id, size: CGSize(width: 280, height: height),
        fixtures: fixtures.merging(GalleryFixtures.teammatesList) { $1 }, setup: load
      ) {
        SidebarView(
          folderCollapse: SidebarCollapse(key: "gallery.sidebar.folders", seed: folded)
        )
        .environment(
          \.projectDrag,
          ProjectDrag(
            dragged: draggingFolder == nil ? dragging.map(GalleryFixtures.root) : nil, draggedFolder: draggingFolder,
            hovering: hovering))
      }
    }

    @MainActor static func load(_ stage: GalleryStage) async {
      await GalleryFixtures.loadHome(stage.host)
      await stage.model.automations.refresh()
      await stage.model.inbox.refresh()
      await stage.model.teammates.refresh()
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

  /// The pinned card over the sidebar's background, the bottom row under it.
  private struct PinnedUsageStory: View {
    @Environment(\.theme) private var theme

    var body: some View {
      VStack(spacing: 0) {
        SidebarPinnedUsage()
        SidebarBottomBar()
      }
      .background(theme.sidebar)
    }
  }
#endif
