import AppKit
import ArgusCore
import ArgusUI
import SwiftUI

/// Whether each panel's context card is collapsed to its switcher, remembered per panel.
enum ContextCardPreference {
  static func key(_ panel: SessionPanel) -> String { "argus:contextCard.collapsed.\(panel.rawValue)" }
  /// Agent opens with the card out; Code and Git keep it to its switcher so their own bars stay clear.
  static func collapsedByDefault(_ panel: SessionPanel) -> Bool { panel != .agents }
}

/// The session at a glance, at the top right of its panel: the Agent / Code /
/// Git switcher, then (unless collapsed) the machine it's on, opening it in an
/// editor, its run command, huddle and the agent's MCP servers, its ticket and
/// designs, its branch, pushing it, how much it has changed (per repository on a
/// cross-project session), and its recent chats.
struct SessionContextCard: View {
  @Environment(DesktopModel.self) private var model
  @Environment(HostStore.self) private var store
  @Environment(RemoteHostsStore.self) private var hosts
  @Environment(\.theme) private var theme
  @Environment(\.openURL) private var openURL
  let session: RemoteSession
  let panel: SessionPanel
  @AppStorage private var savedCollapsed: Bool
  /// Too narrow to stay open, the card folds; the chevron can still open it over the panel for a moment.
  let roomToOpen: Bool
  @State private var peeking = false
  @State private var path: String?
  @State private var editors: [ArgusProtocol.EditorDescriptor] = []
  @State private var gitState = ContextCardGitState()
  /// The cross-project repositories' sections, measured so 3+ of them scroll instead of outgrowing the window.
  @State private var reposHeight: CGFloat = 0
  @State private var showingChats = false
  @State private var chatCount: Int?
  @AppStorage("argus:contextCard.editor") private var lastEditor = ""

  init(session: RemoteSession, panel: SessionPanel, roomToOpen: Bool = true) {
    self.session = session
    self.panel = panel
    self.roomToOpen = roomToOpen
    _savedCollapsed = AppStorage(wrappedValue: ContextCardPreference.collapsedByDefault(panel), ContextCardPreference.key(panel))
  }

  private var hostId: HostId { model.host(ofSession: session.id) }
  private var isLocal: Bool { hostId == Hosts.local }
  private var ready: Bool { session.status == .ready && !session.isUnavailable }
  private var collapsed: Bool { roomToOpen ? savedCollapsed : !peeking }
  /// Every repository of a cross-project session, primary first, even on a linked repo's card; empty for a single-repo one.
  private var repos: [CrossProjectRepo] { store.crossProjectRepos(of: session) }
  /// Where the session's ticket and designs live: a cross-project session's primary.
  private var primary: RemoteSession { store.crossProjectPrimary(of: session) ?? session }

  var body: some View {
    ContextCard(chrome: !collapsed) {
      switcher
      if !collapsed { details }
    }
    .onChange(of: roomToOpen) { peeking = false }
    .argusSheet(isPresented: $showingChats) {
      RecentChatsSheet(session: session) { Task { await loadChatCount() } }
    }
    .task(id: "\(session.id):\(session.status.rawValue)") { await loadPaths() }
    .task(id: SessionChats.reloadKey(session, store: store)) { await loadChatCount() }
  }

  @ViewBuilder private var details: some View {
    ContextCardDivider()
    if session.setupPending == true, !session.isUnavailable { SetupContextRow(session: session) }
    machineRow
    if isLocal, let path, let editor = preferredEditor { editorRow(path: path, editor: editor) }
    // Run and share belong to the agent view; Code and Git have their own tools.
    if ready, (model.sessionPanel ?? .agents) == .agents {
      RunControl(session: session, inCard: true)
      HuddleToolbarButton(sessionId: session.id, inCard: true)
        .buttonStyle(ContextRowButtonStyle())
      if let agent = model.agentInFront {
        McpContextRow(agentId: agent.agentId)
        if AppPreferences.shared.showUsageLimitsInDetails { UsageLimitsContextRows(runner: agent.runnerId, accountId: agent.accountId) }
      }
    }
    // No branch to show or push in a scratch pad's or a run's folder.
    if !session.isOutsideProjects {
      ContextCardDivider()
      if let issue = primary.linkedIssue { linkedIssueRow(issue) }
      ForEach(primary.designRefs ?? [], id: \.url) { designRow($0) }
      if repos.isEmpty {
        SessionGitRows(session: session, state: gitState)
      } else {
        repoSections
      }
    }
    ContextCardDivider()
    chatsRow
  }

  // MARK: Switcher

  /// Agent, Code and Git (⌘1–⌘3), and the chevron that folds the card down to them.
  private var switcher: some View {
    ContextCardSegments(
      segments: SessionPanel.allCases.map { panel in
        ContextCardSegment(
          id: panel, title: panel.title, symbol: panel.symbol, help: ShortcutCommand.panel(panel).help(panel.title))
      },
      selection: model.sessionPanel ?? panel
    ) { picked in
      model.show(picked, via: .card)
    } trailing: {
      Button {
        if roomToOpen { savedCollapsed.toggle() } else { peeking.toggle() }
        MacTelemetry.capture(.contextCardUsed(action: collapsed ? .collapse : .expand))
      } label: {
        Label(collapsed ? "Show Session Details" : "Hide Session Details", systemImage: collapsed ? "chevron.down" : "chevron.up")
      }
      .buttonStyle(FlatIconButtonStyle(size: 22))
      .help(collapsed ? "Show session details" : "Hide session details")
    }
  }

  // MARK: Chats

  private var chatsRow: some View {
    Button {
      showingChats = true
      MacTelemetry.capture(.contextCardUsed(action: .recentChats))
    } label: {
      ContextCardRow(icon: Icon.history, title: "Recent Chats", muted: chatCount == 0) {
        if let chatCount, chatCount > 0 {
          Text("\(chatCount)").font(.scaled(size: 11).monospacedDigit()).foregroundStyle(theme.textSecondary)
        }
      }
    }
    .buttonStyle(ContextRowButtonStyle())
    .help("Search, read and resume this session's past chats")
  }

  private func loadChatCount() async {
    if let entries = await store.chatHistory(for: session) { chatCount = entries.count }
  }

  // MARK: Machine and editor

  private var machineRow: some View {
    ContextSplitRow {
      reveal()
    } row: {
      ContextCardRow(icon: isLocal ? "laptopcomputer" : Icon.desktop, title: hosts.label(hostId)) {
        if !isLocal { StatusDot(tone: hosts.state(hostId).tone) }
      }
    } menu: {
      if isLocal, path != nil {
        ChromeMenuItem("Reveal in Finder", icon: AppIcons.finder) { reveal() }
      }
      if path != nil {
        ChromeMenuItem("Copy Path", icon: .symbol(Icon.copy)) { copyPath() }
      }
    }
    .help(path.map { isLocal ? "Reveal \(Self.tilde($0)) in Finder" : "\(Self.tilde($0)) on \(hosts.label(hostId))" } ?? "")
  }

  private func editorRow(path: String, editor: EditorChoice) -> some View {
    ContextSplitRow {
      open(editor, path: path)
    } row: {
      ContextCardRow(icon: editor.icon, title: "Open in \(editor.name)")
    } menu: {
      for choice in editorChoices {
        ChromeMenuItem(choice.name, icon: choice.icon) { open(choice, path: path) }
      }
    }
  }

  // MARK: Git

  /// One section per repository, each acting on its own session; a long list scrolls inside the card.
  private var repoSections: some View {
    ScrollView(.vertical) {
      VStack(alignment: .leading, spacing: 0) {
        ForEach(Array(repos.enumerated()), id: \.element.id) { index, repo in
          if index > 0 { ContextCardDivider() }
          ContextCardRepoHeader(repo: repo)
          if let repoSession = repo.session {
            SessionGitRows(session: repoSession, state: gitState)
          }
        }
      }
      .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { reposHeight = $0 }
    }
    .scrollBounceBehavior(.basedOnSize)
    .frame(height: min(reposHeight, TextScale.shared(Self.maxReposHeight)))
  }

  /// About two and a half repositories' rows: enough to see a third is there to scroll to.
  private static let maxReposHeight: CGFloat = 340

  /// The issue the session was started from: a Linear one opens on the Issues
  /// screen, a GitHub one on GitHub.
  private func linkedIssueRow(_ issue: RemoteLinkedIssue) -> some View {
    ContextSplitRow {
      MacTelemetry.capture(.contextCardUsed(action: .linkedIssue))
      if issue.isGithub {
        if let url = URL(string: issue.url) { openURL(url) }
      } else {
        model.navigate(.issues(issue: issue.identifier))
      }
    } row: {
      ContextCardRow(icon: Icon.issue, title: "\(issue.identifier) \(issue.title)")
    } menu: {
      if let url = URL(string: issue.url) {
        ChromeMenuItem(
          issue.isGithub ? "Open on GitHub" : "Open in Linear", icon: .symbol(Icon.openExternal)
        ) { openURL(url) }
      }
      ChromeMenuItem("Copy Issue ID", icon: .symbol(Icon.copy)) { Clipboard.copy(issue.identifier) }
    }
    .help("Open \(issue.identifier)")
  }

  /// A Figma frame the session's work should match; opens it in the design viewer.
  private func designRow(_ design: RemoteDesignRef) -> some View {
    ContextSplitRow {
      MacTelemetry.capture(.contextCardUsed(action: .design))
      model.navigate(.design(url: design.url, sessionId: session.id))
    } row: {
      ContextCardRow(icon: Icon.design, title: design.name)
    } menu: {
      if let url = URL(string: design.url) {
        ChromeMenuItem("Open in Figma", icon: .symbol(Icon.openExternal)) { openURL(url) }
      }
      ChromeMenuItem("Copy Link", icon: .symbol(Icon.copy)) { Clipboard.copy(design.url) }
    }
    .help("Open the \(design.name) design")
  }

  // MARK: Actions

  private func reveal() {
    guard let path else { return }
    if !isLocal { return copyPath() }
    MacTelemetry.capture(.contextCardUsed(action: .reveal))
    guard let backend = store.backend else { return }
    Task { _ = try? await backend.request(ArgusProtocol.Commands.RevealInFinder.self, .init(path: path)) }
  }

  private func copyPath() {
    guard let path else { return }
    MacTelemetry.capture(.contextCardUsed(action: .copyPath))
    Clipboard.copy(path)
  }

  private func open(_ editor: EditorChoice, path: String) {
    MacTelemetry.capture(.contextCardUsed(action: .openEditor))
    lastEditor = editor.id
    guard let backend = store.backend else { return }
    switch editor.kind {
    case .builtIn(let id):
      Task { _ = try? await backend.request(ArgusProtocol.Commands.OpenInEditor.self, .init(editorId: id, path: path)) }
    case .custom(let command):
      Task {
        _ = try? await backend.request(ArgusProtocol.Commands.OpenInCustomEditor.self, .init(command: command, path: path))
      }
    }
  }

  private func loadPaths() async {
    guard let backend = store.backend else { return }
    path = (try? await backend.request(ArgusProtocol.Commands.GetSession.self, .init(id: session.id)))??.path
    guard isLocal, editors.isEmpty else { return }
    editors = (try? await backend.request(ArgusProtocol.Commands.ListEditors.self, EmptyParams()))?
      .filter { $0.available && !["iterm", "terminal"].contains($0.id) } ?? []
  }

  // MARK: Editors

  struct EditorChoice: Identifiable {
    enum Kind {
      case builtIn(String)
      case custom(command: String)
    }
    let id: String
    let name: String
    let kind: Kind

    @MainActor var icon: ChromeIcon {
      switch kind {
      case .builtIn(let id): AppIcons.icon(editorId: id)
      case .custom: .symbol(Icon.openExternal)
      }
    }
  }

  private var editorChoices: [EditorChoice] {
    editors.map { EditorChoice(id: $0.id, name: $0.name, kind: .builtIn($0.id)) }
      + AppPreferences.shared.customEditors.map {
        EditorChoice(id: "custom:\($0.name)", name: $0.name, kind: .custom(command: $0.command))
      }
  }

  /// The editor last opened from a card, else the first one found.
  private var preferredEditor: EditorChoice? {
    editorChoices.first { $0.id == lastEditor } ?? editorChoices.first
  }

  static func tilde(_ path: String) -> String {
    let home = NSHomeDirectory()
    return path.hasPrefix(home) ? "~" + path.dropFirst(home.count) : path
  }
}

/// The context card at the top right of a session panel. Collapsed it sits
/// in the panel's top bar, which keeps `barReserve` clear for it; expanded it
/// hangs down over the panel from there.
struct SessionContextCardOverlay: ViewModifier {
  let session: RemoteSession?
  let panel: SessionPanel
  /// The top bar's height, to centre the collapsed card in it.
  var barHeight: CGFloat = ContextCardMetrics.collapsedHeight
  var roomToOpen = true

  static let margin: CGFloat = 8
  /// Narrower than this and the reading column couldn't step clear of the card.
  static let minWidth: CGFloat = 760
  /// What the reading column keeps clear of: the card, its margin and a gap.
  static var reserve: CGFloat { ContextCardMetrics.width + margin + 16 }
  /// What a panel's top bar leaves free at its trailing end for the card.
  static var barReserve: CGFloat { ContextCardMetrics.width + margin * 2 }

  func body(content: Content) -> some View {
    content.overlay(alignment: .topTrailing) {
      if let session {
        SessionContextCard(session: session, panel: panel, roomToOpen: roomToOpen)
          .padding(.top, max(0, (barHeight - ContextCardMetrics.collapsedHeight) / 2))
          .padding(.trailing, Self.margin)
      }
    }
  }
}

extension View {
  func sessionContextCard(
    _ session: RemoteSession?, panel: SessionPanel, barHeight: CGFloat? = nil, roomToOpen: Bool = true
  ) -> some View {
    modifier(
      SessionContextCardOverlay(
        session: session, panel: panel, barHeight: barHeight ?? ContextCardMetrics.collapsedHeight,
        roomToOpen: roomToOpen))
  }
}
