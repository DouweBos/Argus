import ArgusUI
import GroveUIKit
import SwiftUI

/// The three panels: workspace sidebar, agent control, and the side panel's tabs.
struct MainWindow: View {
  @Environment(DesktopModel.self) private var model
  @Environment(\.openWindow) private var openWindow
  @Environment(\.openSettings) private var openSettings
  @Environment(HostStore.self) private var store
  @State private var imageViewer = ImageViewerState()
  @State private var columns: NavigationSplitViewVisibility = .all
  /// What gave way to make room, not by the user's hand, so it comes back.
  @State private var fit = WindowFit.State(sidebar: .init(shown: true, autoHidden: false))
  @State private var windowWidth: CGFloat = 0
  /// The sidebar column as last drawn; kept while it's hidden.
  @State private var sidebarWidth: CGFloat = 272

  /// The device whose details are open, as the route says.
  private var deviceSelection: Binding<DeviceRef?> {
    Binding(
      get: {
        guard case .device(let platform, let key) = model.route else { return nil }
        return DeviceRef(platform: platform, deviceKey: key)
      },
      set: { ref in
        let next: DesktopRoute = ref.map { .device(platform: $0.platform, deviceKey: $0.deviceKey) } ?? .devices
        if next != model.route { model.navigate(next) }
      })
  }

  var body: some View {
    NavigationSplitView(columnVisibility: $columns) {
      SidebarView()
        // Room for the screens along the sidebar's foot.
        .navigationSplitViewColumnWidth(min: 256, ideal: 272, max: 380)
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { if $0 > 0 { sidebarWidth = $0 } }
    } detail: {
      // The side panel keeps the size it was given and the centre takes the
      // rest; a split view's detail column would grow with the window and
      // leave the chat squeezed. Maximized, it covers the centre, which stays
      // laid out underneath so the session's toolbar keeps its items.
      DockedPanelSplit(
        dock: panelDock, width: panelWidth, height: panelHeight,
        centreMinWidth: contentMinWidth, showsPanel: model.sidePanelVisible && !panelMaximized
      ) {
        centre.overlay {
          if panelMaximized { SidePanel(sessionId: model.route.sessionId) }
        }
      } panel: {
        SidePanel(sessionId: model.route.sessionId)
      }
      .environment(\.panelDockedToFit, fit.panelAtBottom)
      .environment(\.gitSidebarCollapsed, fit.gitSidebarCollapsed)
      .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { model.toolbarLayout.detailWidth = $0 }
      .modifier(CanvasBackground())
    }
    // One flat canvas: the toolbar draws no bar of its own over it.
    .toolbarBackgroundVisibility(.hidden, for: .windowToolbar)
    .flatFullScreenTitlebar()
    .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width in
      windowWidth = width
      fitColumns()
    }
    .onChange(of: model.route) { fitColumns() }
    .onChange(of: AppPreferences.shared.panelDock) { fitColumns() }
    .onChange(of: model.sidePanelVisible) { fitColumns() }
    .onChange(of: panelMaximized) { fitColumns() }
    .onChange(of: panelWidth.wrappedValue) { fitColumns() }
    .onChange(of: sidebarWidth) { fitColumns() }
    // One image viewer for the window: a card over the window, as the desktop shows one.
    .overlay { ImageViewerPanel() }
    // Menus, keys and toolbar items have no view of their own to hang a git dialog on.
    .gitDialogs(model.gitDialogs)
    .argusGitUI()
    .onChange(of: imageViewer.isPresented) { _, shown in
      if shown { MacTelemetry.capture(.imageViewerUsed(action: .open)) }
    }
    .overlay(alignment: .bottom) { GitCommandNotice() }
    .overlay(alignment: .top) {
      if model.palette.isPresented {
        ZStack(alignment: .top) {
          PaletteScrim { model.palette.isPresented = false }
          CommandPaletteView().padding(.top, 72)
        }
      }
    }
    .modifier(ProjectFlows())
    .modifier(HandoffActivity())
    // Scene actions only views get; the assistant and the menus need them from the model.
    .onAppear {
      model.openSceneWindow = { id in openWindow(id: id) }
      model.openSettingsWindow = { openSettings() }
    }
    .modifier(RunnerSetupPresenter(window: .main))
    .argusSheet(item: projectSettingsRepo) { repo in
      ProjectSettingsSheet(repoRoot: repo.path)
    }
    .argusSheet(item: hostFolderRequest) { HostFolderPicker(request: $0) }
    .environment(imageViewer)
    .environment(\.codeOpener, model)
    .toolbar { HistoryButtons() }
    .themed()
    // A project added while we're up arrives as `projects.changed` alone.
    .task(id: store.projects.map(\.repoRoot)) {
      for project in store.projects where store.sessionsByRepo[project.repoRoot] == nil {
        await model.openProject(project.repoRoot)
      }
    }
  }
}

extension MainWindow {
  /// The centre panel: whatever the route shows.
  private var centre: some View {
    VStack(spacing: 0) {
      WindowTabStrip()
      AccountRemovedNotice()
      HostOfflineBanner()
      StoreErrorBanner()
        .pauseRefusalAlert(store)
      HuddleJoinRequests()
      Group {
        if let sessionId = model.route.sessionId {
          SessionView(sessionId: sessionId)
        } else if model.route == .agents {
          AgentsOverview()
        } else if model.route == .runtimes {
          RuntimesOverview()
        } else if model.route.isDevices {
          DevicesScreen(selection: deviceSelection)
        } else if model.route == .pullRequests {
          PullRequestsScreen()
        } else if let (repo, number, guide) = model.route.pullRequestDetail {
          PullRequestDetailScreen(
            repo: repo, number: number, showsGuide: guide, routeTab: model.route.pullRequestTab,
            routeRun: model.route.pullRequestRun)
            .id("\(repo)#\(number)")
        } else if RouteScreen.handles(model.route) {
          RouteScreen(route: model.route)
        } else {
          HomeScreen()
        }
      }
      .frame(maxHeight: .infinity)
    }
  }

  /// The git view's own sidebar and the rule beside it.
  static let gitSidebarWidth: CGFloat = 231
  /// The git view's panes without its sidebar: the changes list (220), the diff (280) and their divider.
  static let gitPanesMinWidth: CGFloat = 509
  static let contentMinWidth: CGFloat = 420
  /// Half a MacBook screen: the app sidebar, a right panel and the git sidebar give way, in that order, to fit.
  static let minWindowWidth: CGFloat = 700

  /// The panel's dock as drawn: the user's, or the bottom while a right panel doesn't fit beside the centre.
  private var panelDock: PanelDock { fit.panelAtBottom ? .bottom : AppPreferences.shared.panelDock }

  private var panelMaximized: Bool { model.panels.isMaximized(model.route.sessionId) }

  /// The width the panel was left at in the session on screen.
  private var panelWidth: Binding<Double> {
    let session = model.route.sessionId
    return Binding(
      get: { model.panels.width(session) },
      set: { model.panels.setWidth($0, session: session) })
  }

  /// The height the panel was left at, docked at the bottom, in the session on screen.
  private var panelHeight: Binding<Double> {
    let session = model.route.sessionId
    return Binding(
      get: { model.panels.height(session) },
      set: { model.panels.setHeight($0, session: session) })
  }

  /// What the window's width leaves room for, as `WindowFit` decides; each part comes back once there's space.
  private func fitColumns() {
    let git = model.route.gitView != nil
    let beside = model.sidePanelVisible && !panelMaximized && AppPreferences.shared.panelDock == .right
    let panel = min(max(panelWidth.wrappedValue, SidePanelModel.minWidth), SidePanelModel.maxWidth)
    let room = WindowFit.Room(
      width: windowWidth, sidebar: sidebarWidth, panel: beside ? panel + SplitHandle.thickness : 0,
      centre: git ? Self.gitPanesMinWidth : Self.contentMinWidth, gitSidebar: git ? Self.gitSidebarWidth : 0)
    var now = fit
    now.sidebar.shown = columns != .detailOnly
    let next = WindowFit.fit(now, room: room)
    guard next != fit || next.sidebar.shown != (columns != .detailOnly) else { return }
    columns = next.sidebar.shown ? .all : .detailOnly
    fit = next
  }

  private var contentMinWidth: CGFloat {
    guard model.route.gitView != nil else { return Self.contentMinWidth }
    return Self.gitPanesMinWidth + (fit.gitSidebarCollapsed ? 0 : Self.gitSidebarWidth)
  }

  private var hostFolderRequest: Binding<HostFolderRequest?> {
    Binding(get: { model.hostFolderRequest }, set: { model.hostFolderRequest = $0 })
  }

  private var projectSettingsRepo: Binding<RepoPath?> {
    Binding(
      get: { model.projectSettingsRepo.map(RepoPath.init) },
      set: { model.projectSettingsRepo = $0?.path })
  }
}

/// A repo root as a sheet item.
struct RepoPath: Identifiable {
  let path: String
  var id: String { path }
}

/// Peacock's tokens for the system appearance, in any window, at the
/// display size picked in Settings.
private struct Themed: ViewModifier {
  @Environment(\.colorScheme) private var colorScheme

  func body(content: Content) -> some View {
    let prefs = AppPreferences.shared
    let theme = Theme.resolved(for: colorScheme, colorTheme: prefs.colorTheme)
    content
      .environment(\.theme, theme)
      .tint(theme.tint)
      // Explicit `.borderedProminent` keeps the tint; every other button draws a label-coloured title.
      .buttonStyle(.argusAutomatic)
      .dynamicTypeSize(prefs.dynamicTypeSize)
      .controlSize(prefs.controlSize)
      .font(prefs.bodyFont)
  }
}

extension View {
  func themed() -> some View { modifier(Themed()) }
}

/// Dims the window behind the palette; a click outside closes it.
private struct PaletteScrim: View {
  @Environment(\.theme) private var theme
  let close: () -> Void

  var body: some View {
    theme.scrim
      .ignoresSafeArea()
      .contentShape(.rect)
      .onTapGesture(perform: close)
      .accessibilityHidden(true)
  }
}

/// The window's flat canvas, up under the toolbar; a modifier so it reads the themed environment.
private struct CanvasBackground: ViewModifier {
  @Environment(\.theme) private var theme

  func body(content: Content) -> some View {
    content.background(theme.bg.ignoresSafeArea())
  }
}
