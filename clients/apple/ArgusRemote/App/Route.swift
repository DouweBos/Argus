import ArgusCore
import ArgusUI
import Foundation

/// Every screen the stack can push. One case per screen, carrying exactly what
/// that screen needs to load itself — so a notification tap or a deep link can
/// construct a destination without the sender knowing anything else.
enum Route: Hashable {
  case pair
  case computer(deviceId: String)
  case projects
  /// Every agent across projects, as the desktop's `/agents`.
  case agents
  case project(repoRoot: String, name: String)
  /// One session: its agents as tabs, its tools in a details sheet.
  case session(id: String, label: String, repoRoot: String)
  /// The start composer on a new worktree; nil opens on the last active project with a project chip.
  case newSession(repoRoot: String?)
  /// A compare run's slots, scored side by side.
  case compareRun(groupId: String)
  /// Archived sessions, to open or restore.
  case archivedSessions
  /// The same screen, opened on one agent before its session is known.
  case agent(id: String, label: String)
  case stoppedAgent(historyId: String, repoRoot: String, label: String, branch: String, runnerSessionId: String)
  case changes(sessionId: String, label: String)
  /// The session's agent turns, newest first, as the desktop's `/git/timeline`.
  case timeline(sessionId: String, label: String)
  /// Changes opened on one agent turn, from the timeline.
  case turnChanges(sessionId: String, label: String, checkpointId: String)
  /// One changed file's diff; `mode` is the Changes screen's `branch` or `working`.
  case fileDiff(sessionId: String, path: String, mode: String)
  /// One session file, read-only. `path` may be absolute; `line` is 1-based.
  case file(sessionId: String, path: String, line: Int?, source: FileViewSource)
  /// Fuzzy file finder over a session's worktree.
  case quickOpen(sessionId: String, label: String)
  /// Text search across a session's worktree.
  case fileSearch(sessionId: String, label: String)
  /// A session's terminals, read-only.
  case terminals(sessionId: String, label: String)
  case terminal(id: String, label: String)
  /// An agent's MCP servers; pushed from the iPad side panel's details.
  case mcpServers(agentId: String)
  /// A session's stashes and tags.
  case stashes(sessionId: String, label: String)
  case branches(sessionId: String, repoRoot: String, label: String)
  case branch(sessionId: String, repoRoot: String, branch: RemoteGitBranch)
  case commit(sessionId: String, hash: String, subject: String)
  case branchCompare(sessionId: String, left: String, right: String)
  /// The repository's GitHub Actions runs, as the desktop's `/git/actions`.
  case actions(sessionId: String, label: String)
  /// One run's jobs and steps: `/git/actions?run=`.
  case actionsRun(sessionId: String, runId: Int, label: String)
  /// One job's log: `/git/actions?run=&job=`.
  case actionsJob(sessionId: String, runId: Int, jobId: Int, label: String)
  /// A workflow's definition at a commit or branch, read-only.
  case workflowFile(sessionId: String, path: String, ref: String, label: String)
  case devices
  case device(id: String, platform: RemotePlatform, name: String, isTv: Bool)
  case inbox
  /// One proposal in full, as the desktop's `/inbox/proposals/:proposalId`.
  case proposal(id: String)
  case pullRequests
  /// Your open Linear issues, as the desktop's `/issues`.
  case issues
  /// One Linear issue (`ENG-123`), as the desktop's `/issues/:issue`.
  case issue(ref: String)
  /// A Figma frame in the design viewer, for a session when it has one.
  case design(url: String, sessionId: String?)
  /// `tab` scrolls to that section: the route's `?tab=checks`.
  case pullRequest(repo: String, number: Int, label: String, tab: PullRequestTab? = nil)
  /// `?tab=checks&run=&job=`: a check's Actions run, pushed over its pull request.
  case pullRequestRun(repo: String, number: Int, runId: Int, jobId: Int?)
  /// A session's or pull request's review guide.
  case reviewGuide(target: ReviewGuideTarget, label: String)
  case automations
  case automation(id: String, label: String)
  /// One page of an automation's settings.
  case automationSection(id: String, section: AutomationSection)
  case quickRun
  /// Nil id creates a new automation.
  case automationEditor(id: String?, label: String)
  /// "Describe it": a sentence in, a draft to review and create.
  case describeAutomation
  /// "Describe it" from the teammate gallery: the same draft, promoted into a new teammate.
  case describeTeammate
  /// What runs next across every automation and duty.
  case upcomingRuns
  case run(id: String, label: String)
  /// The named agents on this computer: the Teammates tab's root.
  case teammates
  /// Starting teammates to pick from.
  case teammateGallery
  /// One teammate: a conversation, or one of its settings pages.
  case teammate(id: String, page: TeammatePage)
  /// The computer's recipes for new projects.
  case blueprints
  /// Nil id is a new blueprint, prefilled from a generated draft when there is one.
  case blueprint(id: String?)
  /// Pick projects for Claude to draft a blueprint from.
  case generateBlueprint
  /// A new project from a blueprint; nil picks the first.
  case newProject(blueprintId: String?)
  /// Clone a repository from a URL into a new project on the computer.
  case cloneRepository
  /// The computer's custom widgets and the templates, brought to `focus`.
  case widgets(focus: WidgetsFocus?)
  /// The skills the runners load on the computer.
  case skills
  /// Install a skill, from a link when one is given.
  case installSkill(url: String?)
  /// Agents, sessions and teammates by name; the query rides along for a link.
  case search(query: String)
  case settings
  /// One page of Settings.
  case settingsPage(SettingsPane)
  /// Warnings and errors shown this launch, as the desktop's `/notifications`.
  case notifications
  case computers
  /// One of the connected computer's integrations, to connect or disconnect.
  case integration(IntegrationKind)
  case account
  case addComputer
  case claudeAccounts
  /// The ACP Registry's agents, to add as runners on the computer.
  case runnerRegistry
  case usage
  /// One model's detail under Cost or Tokens, as the desktop's `/usage/:tab/models/:runner/:model`.
  case usageModel(tab: UsageTab, runner: String, model: String, range: ArgusProtocol.UsageRange)
  /// The model price editor, as the desktop's `/usage/prices`.
  case usagePrices
  /// Which models Usage counts, as the desktop's `/usage/models`.
  case usageModels
  /// The phone's fifth tab: every destination without a tab of its own.
  case more

  /// The route pattern, never a project, branch, agent or device name — the
  /// Mac's `ArgusRoute.pattern` where the phone has the same screen, so one
  /// screen reads the same from either app. Phone-only screens follow its style.
  var pattern: String {
    switch self {
    case .agents: ArgusRoute.agents.pattern
    case .session, .agent: ArgusRoute.session(id: "", agentId: nil).pattern
    case .compareRun(let id): ArgusRoute.compareRun(groupId: id).pattern
    case .archivedSessions: ArgusRoute.archivedSessions.pattern
    case .changes(let id, _): ArgusRoute.sessionGit(id: id, view: .working).pattern
    case .timeline(let id, _): ArgusRoute.sessionGit(id: id, view: .timeline(turn: nil)).pattern
    case .turnChanges(let id, _, let turn): ArgusRoute.sessionGit(id: id, view: .timeline(turn: turn)).pattern
    case .fileDiff: "/sessions/:sessionId/git/working/diff"
    case .stashes(let id, _): ArgusRoute.sessionGit(id: id, view: .stashes).pattern
    case .branches(let id, _, _): ArgusRoute.sessionGit(id: id, view: .branches(nil)).pattern
    case .branch(let id, _, let branch): ArgusRoute.sessionGit(id: id, view: .branches(branch.name)).pattern
    case .branchCompare(let id, let left, let right):
      ArgusRoute.sessionGit(id: id, view: .compare(left: left, right: right)).pattern
    case .actions(let id, _): ArgusRoute.sessionGit(id: id, view: .actions(run: nil, job: nil)).pattern
    case .actionsRun(let id, let run, _): ArgusRoute.sessionGit(id: id, view: .actions(run: run, job: nil)).pattern
    case .actionsJob(let id, let run, let job, _):
      ArgusRoute.sessionGit(id: id, view: .actions(run: run, job: job)).pattern
    case .workflowFile(let id, let path, let ref, _):
      ArgusRoute.sessionGit(id: id, view: .actionsWorkflowFile(path: path, ref: ref)).pattern
    case .file(let id, let path, let line, _): ArgusRoute.sessionCode(id: id, path: path, line: line).pattern
    case .devices: ArgusRoute.devices.pattern
    case .device(let id, let platform, _, _): ArgusRoute.device(platform: platform.rawValue, deviceKey: id).pattern
    case .inbox: ArgusRoute.inbox().pattern
    case .proposal(let id): ArgusRoute.proposal(id: id).pattern
    case .pullRequests: ArgusRoute.pullRequests.pattern
    case .pullRequest(let repo, let number, _, _), .pullRequestRun(let repo, let number, _, _):
      ArgusRoute.pullRequest(repo: repo, number: number).pattern
    case .reviewGuide(.session(let id), _): ArgusRoute.sessionGit(id: id, view: .guide).pattern
    case .reviewGuide(.pullRequest(let repo, let number, _), _):
      ArgusRoute.pullRequestGuide(repo: repo, number: number).pattern
    case .issues: ArgusRoute.issues().pattern
    case .issue(let ref): ArgusRoute.issues(issue: ref).pattern
    case .design(let url, let sessionId): ArgusRoute.design(url: url, sessionId: sessionId).pattern
    case .automations: ArgusRoute.automations.pattern
    case .automation(let id, _): ArgusRoute.automation(id: id, runId: nil).pattern
    case .automationSection(let id, let section): ArgusRoute.automationSection(id: id, section: section).pattern
    case .quickRun: ArgusRoute.quickRun(runId: nil).pattern
    case .run(let id, _): ArgusRoute.automation(id: "", runId: id).pattern
    case .teammates: ArgusRoute.teammates.pattern
    case .teammateGallery: ArgusRoute.teammateGallery.pattern
    case .teammate(let id, let page): ArgusRoute.teammate(id: id, page: page).pattern
    case .blueprints: ArgusRoute.blueprints.pattern
    case .blueprint(let id): ArgusRoute.blueprint(id: id).pattern
    case .generateBlueprint: ArgusRoute.generateBlueprint.pattern
    case .newProject(let id): ArgusRoute.newProject(blueprintId: id).pattern
    case .cloneRepository: ArgusRoute.cloneRepository.pattern
    case .widgets(let focus): ArgusRoute.widgets(focus: focus).pattern
    case .skills: ArgusRoute.skills.pattern
    case .installSkill: ArgusRoute.installSkill().pattern
    case .notifications: ArgusRoute.notifications.pattern
    case .usage: ArgusRoute.usage(.limits).pattern
    case .usageModel(let tab, let runner, let model, _): ArgusRoute.usageModel(tab, runner: runner, model: model).pattern
    case .usagePrices: ArgusRoute.usagePrices.pattern
    case .usageModels: ArgusRoute.usageModels.pattern
    case .projects: ArgusRoute.home.pattern
    case .project: "/projects/:repoRoot"
    case .newSession: "/sessions/new"
    case .stoppedAgent: "/projects/:repoRoot/stopped-agents/:historyId"
    case .quickOpen: "/sessions/:sessionId/code/quick-open"
    case .fileSearch: "/sessions/:sessionId/code/search"
    case .terminals: "/sessions/:sessionId/terminals"
    case .terminal: "/terminals/:terminalId"
    case .mcpServers: "/agents/:agentId/mcp"
    case .commit: "/sessions/:sessionId/git/commits/:hash"
    case .automationEditor(let id, _): id == nil ? "/automations/new" : "/automations/:automationId/edit"
    case .describeAutomation: ArgusRoute.describeAutomation.pattern
    case .describeTeammate: ArgusRoute.describeTeammate.pattern
    case .upcomingRuns: ArgusRoute.upcomingRuns.pattern
    case .search: "/search"
    case .pair: "/pair"
    case .settings: "/settings"
    case .settingsPage(let page): "/settings/\(page.rawValue.replacingOccurrences(of: "_", with: "-"))"
    case .computers: "/settings/computers"
    case .computer: "/settings/computers/:deviceId"
    case .addComputer: "/settings/computers/new"
    case .integration(let kind): "/settings/integrations/\(kind.rawValue)"
    case .account: "/settings/account"
    case .claudeAccounts: "/settings/accounts"
    case .runnerRegistry: "/settings/accounts/registry"
    case .more: "/more"
    }
  }
}

/// The top-level destinations, as the Mac's sidebar lists them. A phone has
/// room for five tabs, so the rest live under More; an iPad's sidebar lists
/// them all.
enum AppSection: String, Hashable, CaseIterable, Identifiable {
  case home, inbox, agents, devices, teammates, issues, pullRequests, blueprints, widgets, skills, usage, notifications,
    settings, more

  var id: String { rawValue }

  /// The phone's tab bar.
  static let tabs: [AppSection] = [.home, .inbox, .agents, .teammates, .more]
  /// The iPad sidebar's everyday rows, then the occasional ones — the Mac's
  /// primary list and its foot. Issues only shows with Linear connected.
  static let primary: [AppSection] = [.home, .inbox, .agents, .devices, .teammates, .issues]
  static let secondary: [AppSection] = [.pullRequests, .blueprints, .widgets, .skills, .usage, .notifications, .settings]
  /// What More lists, in order.
  static let underMore: [AppSection] = [
    .pullRequests, .blueprints, .widgets, .skills, .issues, .devices, .usage, .notifications, .settings,
  ]

  /// Where this section lives on a phone: its own tab, or More.
  var tab: AppSection { Self.tabs.contains(self) ? self : .more }

  /// The screen at the section's root.
  var root: Route {
    switch self {
    case .home: .projects
    case .inbox: .inbox
    case .agents: .agents
    case .devices: .devices
    case .teammates: .teammates
    case .issues: .issues
    case .pullRequests: .pullRequests
    case .blueprints: .blueprints
    case .widgets: .widgets(focus: nil)
    case .skills: .skills
    case .usage: .usage
    case .notifications: .notifications
    case .settings: .settings
    case .more: .more
    }
  }

  var title: String {
    switch self {
    case .home: "Home"
    case .inbox: "Inbox"
    case .agents: "Agents"
    case .devices: "Devices"
    case .teammates: "Teammates"
    case .issues: "Issues"
    case .pullRequests: "Pull Requests"
    case .blueprints: "Blueprints"
    case .widgets: "Widgets"
    case .skills: "Skills"
    case .usage: "Usage"
    case .notifications: "Notifications"
    case .settings: "Settings"
    case .more: "More"
    }
  }

  var symbol: String {
    switch self {
    case .home: Icon.home
    case .inbox: Icon.inbox
    case .agents: Icon.agents
    case .devices: Icon.devices
    case .teammates: Icon.teammates
    case .issues: Icon.issues
    case .pullRequests: Icon.pullRequests
    case .blueprints: Icon.blueprint
    case .widgets: Icon.widgets
    case .skills: Icon.skills
    case .usage: Icon.usage
    case .notifications: Icon.notifications
    case .settings: Icon.settings
    case .more: Icon.more
    }
  }
}

/// What the iPad sidebar can have selected: a section, or something inside
/// one. Selection drives the detail column, which is what a `NavigationLink`
/// cannot do across columns — it only ever pushes onto its own stack.
struct ProjectRef: Hashable {
  var repoRoot: String
  var name: String
}

enum SidebarItem: Hashable {
  case section(AppSection)
  /// Carries its project so selecting it can seed the same stack the user
  /// would have built by hand.
  case session(id: String, label: String, repoRoot: String, projectName: String)

  /// Identity is the session id alone — the surrounding detail is there to
  /// build the path, not to tell two selections apart. Without this, a
  /// selection made from the sidebar wouldn't match one made by navigating.
  static func == (lhs: SidebarItem, rhs: SidebarItem) -> Bool {
    switch (lhs, rhs) {
    case (.section(let a), .section(let b)): a == b
    case (.session(let a, _, _, _), .session(let b, _, _, _)): a == b
    default: false
    }
  }

  func hash(into hasher: inout Hasher) {
    switch self {
    case .section(let section):
      hasher.combine(0)
      hasher.combine(section)
    case .session(let id, _, _, _):
      hasher.combine(1)
      hasher.combine(id)
    }
  }
}

/// Navigation state, owned by the root so a notification can drive it from
/// outside the view tree. Each section keeps its own stack, which is what a
/// `TabView` expects and what users expect when switching back to a tab.
@MainActor
@Observable
final class Router {
  var section: AppSection = .home
  /// The assistant's sheet, over whatever is on screen.
  var assistantShown = false
  /// One stack per section, used on a phone and in the middle column.
  var paths: [AppSection: [Route]] = [:] {
    didSet { for (section, stack) in paths { focusOpened(from: oldValue[section] ?? [], to: stack) } }
  }

  /// True wherever there is room for a sidebar beside the content.
  var isSplit = false
  /// Projects folded shut on Home and in the iPad sidebar, kept across launches as the Mac keeps its own.
  var collapsedProjects = Router.stored("sidebar.collapsedProjects") {
    didSet { UserDefaults.standard.set(collapsedProjects.sorted(), forKey: "sidebar.collapsedProjects") }
  }
  /// Project folders folded shut on Home and in the iPad sidebar; each device's own choice.
  var collapsedFolders = Router.stored("sidebar.collapsedFolders") {
    didSet { UserDefaults.standard.set(collapsedFolders.sorted(), forKey: "sidebar.collapsedFolders") }
  }
  /// Projects showing their done and snoozed sessions.
  var unfoldedProjects = Router.stored("sidebar.expandedFolds") {
    didSet { UserDefaults.standard.set(unfoldedProjects.sorted(), forKey: "sidebar.expandedFolds") }
  }

  private static func stored(_ key: String) -> Set<String> {
    Set(UserDefaults.standard.stringArray(forKey: key) ?? [])
  }
  /// The session an agent belongs to, once the host has reported it; how an
  /// agent route finds its sidebar row.
  @ObservationIgnored var sessionOfAgent: @MainActor (String) -> String? = { _ in nil }
  /// When set, the detail column is rooted on this project instead of the
  /// section's own screen — so an agent opened from the sidebar has its
  /// project behind it without needing a second entry in the path.
  var detailProject: ProjectRef?

  /// The detail column's stack, on top of whatever roots it.
  ///
  /// One array, not a root plus a stack: swapping the root view changes its
  /// identity, which re-creates the `NavigationStack` and throws away a path
  /// set in the same update — so seeding a path underneath never arrived.
  var detailStack: [Route] = [] {
    didSet { focusOpened(from: oldValue, to: detailStack) }
  }
  /// Set while a rotation moves the stacks, which reopens nothing.
  @ObservationIgnored private var adopting = false
  /// Pushed by the detail root once its new root is up: a task queued beside
  /// the root change still ran before it, and the push was lost.
  var pendingDetail: Route?

  /// The iPad session side panel: shown or not, its tab, and what was opened
  /// inside it. Here rather than on the screen so a size-class change, which
  /// rebuilds the screen, keeps them.
  var panelOpen = false
  var panelTab: SessionPanelTab = .changes
  /// Per session, so each one's panel is as it was left.
  var panelPaths: [String: [Route]] = [:]
  var panelWidth: CGFloat = 380

  /// The side panel is open beside a session's chat in the detail column.
  var panelBesideChat: Bool {
    guard isSplit, panelOpen else { return false }
    switch detailStack.last {
    case .session, .agent: return true
    default: return false
    }
  }
  /// The agent tab in front on each session screen; kept for the same reason.
  var focusedAgents = AgentFocus()
  /// Sessions showing a "New agent" tab, the Mac's `+` in the agent tab strip.
  var newAgentDrafts: Set<String> = []

  /// An agent opened from anywhere (a list, a link, a notification) goes in
  /// front of its session's tabs, over the tab that session last showed.
  private func focusOpened(from old: [Route], to new: [Route]) {
    guard !adopting else { return }
    for case .agent(let id, _) in AgentFocus.opened(from: old, to: new) {
      focusedAgents.request(agentId: id, sessionId: sessionOfAgent(id))
    }
  }

  /// What the sidebar highlights, read off the route: the session open in the
  /// detail column (or about to be), else the section.
  var sidebarSelection: SidebarItem? {
    for route in detailStack.reversed() + [pendingDetail].compactMap({ $0 }) {
      if let item = sessionItem(route) { return item }
    }
    return .section(section)
  }

  /// The sidebar row a route lives under, when it is a session's screen.
  private func sessionItem(_ route: Route) -> SidebarItem? {
    switch route {
    case .session(let id, let label, let repoRoot):
      // Equality is by id, so the empty project name still matches the sidebar's row.
      .session(id: id, label: label, repoRoot: repoRoot, projectName: "")
    case .agent(let id, let label):
      sessionOfAgent(id).map { .session(id: $0, label: label, repoRoot: "", projectName: "") }
    default: nil
    }
  }

  func path(for section: AppSection) -> [Route] { paths[section] ?? [] }

  func push(_ route: Route) {
    guard isSplit else {
      paths[section, default: []].append(route)
      return
    }
    // The split view pops a push that moves the sidebar's selection; land it once the selection has.
    if let item = sessionItem(route), item != sidebarSelection {
      detailStack = []
      pendingDetail = route
      return
    }
    detailStack.append(route)
  }

  /// What the detail column's stack writes back: a link's push goes through `push`.
  func setDetailStack(_ stack: [Route]) {
    if stack.count == detailStack.count + 1, stack.dropLast().elementsEqual(detailStack), let route = stack.last {
      push(route)
    } else {
      detailStack = stack
    }
  }

  /// Open a section at its root. On a phone one without a tab opens inside
  /// More, so back lands on More's list.
  func show(_ section: AppSection) {
    guard !isSplit else {
      apply(.section(section))
      return
    }
    let tab = section.tab
    self.section = tab
    paths[tab] = tab == section ? [] : [section.root]
  }

  /// Apply a sidebar selection: a section swaps what the detail column shows,
  /// a session opens in it.
  func apply(_ item: SidebarItem?) {
    guard let item else { return }
    pendingDetail = nil
    switch item {
    case .section(let section):
      if self.section != section { self.section = section }
      detailProject = nil
      detailStack = []
    case .session(let id, let label, let repoRoot, let projectName):
      // A shortcut into the normal path, not a replacement for it: the
      // project goes underneath so back lands where it always does.
      // A session always lives under Home, but only write that when it
      // actually changes — an `@Observable` write invalidates on assignment,
      // not on difference.
      if section != .home { section = .home }
      // Root the column on the project and push only the session. Assigning a
      // two-element path in one update loses the second push; one push
      // against a stable root does not.
      let project = repoRoot.isEmpty ? nil : ProjectRef(repoRoot: repoRoot, name: projectName)
      let opened = Route.session(id: id, label: label, repoRoot: repoRoot)
      guard detailProject != project else {
        // Same project already rooting the column. Another session still
        // moves the sidebar's selection, which pops a push made with it.
        if sidebarSelection == item {
          detailStack = [opened]
        } else {
          detailStack = []
          pendingDetail = opened
        }
        break
      }
      // Changing what roots the column and pushing onto it in the same
      // update loses the push — SwiftUI rebuilds the stack around the new
      // root first. Let the root land, then push. This is exactly the second
      // tap the user was having to make.
      detailProject = project
      detailStack = []
      pendingDetail = opened
    }
  }

  /// Carry open destinations across a rotation or a Split View resize.
  ///
  /// A phone's More tab has no sidebar row: its first screen becomes the
  /// section on the way to an iPad, and goes back under More on the way back.
  func adopt(split: Bool) {
    guard split != isSplit else { return }
    adopting = true
    defer { adopting = false }
    if split {
      var stack = paths[section] ?? []
      paths[section] = []
      if section == .more, let first = stack.first,
        let owner = AppSection.underMore.first(where: { first.isRoot(of: $0) })
      {
        section = owner
        stack.removeFirst()
      }
      detailStack = stack
    } else {
      let tab = section.tab
      paths[tab] = (tab == section ? [] : [section.root]) + detailStack
      section = tab
      detailStack = []
    }
    isSplit = split
  }

  /// Switch section and open something — used by a notification tap.
  func open(_ route: Route, in section: AppSection) {
    guard route != section.root else {
      show(section)
      return
    }
    // The section's own screen brought to a spot (Widgets at its templates): it replaces the root under More.
    if !isSplit, route.isRoot(of: section), section.tab != section {
      self.section = section.tab
      paths[section.tab] = [route]
      return
    }
    // A stack already showing this agent sees nothing opened, so ask for its tab here.
    if case .agent(let id, _) = route { focusedAgents.request(agentId: id, sessionId: sessionOfAgent(id)) }
    if isSplit {
      let selection = sessionItem(route) ?? .section(section)
      guard self.section != section || detailProject != nil || sidebarSelection != selection else {
        detailStack = [route]
        return
      }
      // A new root, or a new sidebar selection (the split view pops its
      // detail to the root on one), drops a push made in the same update.
      if self.section != section { self.section = section }
      detailProject = nil
      detailStack = []
      pendingDetail = route
    } else {
      let tab = section.tab
      self.section = tab
      paths[tab] = (tab == section ? [] : [section.root]) + [route]
    }
  }

  func pop() {
    if isSplit {
      _ = detailStack.popLast()
    } else {
      _ = paths[section]?.popLast()
    }
  }

  /// Swap the top `dropping` screens for one, so back skips a finished flow.
  func replaceTop(with route: Route, dropping count: Int) {
    if isSplit {
      detailStack.removeLast(min(count, detailStack.count))
      detailStack.append(route)
    } else {
      var path = paths[section] ?? []
      path.removeLast(min(count, path.count))
      path.append(route)
      paths[section] = path
    }
  }

  func popToRoot() {
    pendingDetail = nil
    paths[section] = []
    detailProject = nil
    detailStack = []
  }

  /// The screen on top of what's showing.
  var frontRoute: Route? { isSplit ? detailStack.last : paths[section]?.last }

  /// True when that agent's screen is already the top of the current stack, so a
  /// repeated notification doesn't stack a second copy of it; brings its tab to the front.
  func showAgentIfOpen(_ agentId: String) -> Bool {
    let top = isSplit ? detailStack.last : paths[section]?.last
    guard case .agent(let id, _) = top, id == agentId else { return false }
    focusedAgents.request(agentId: agentId, sessionId: sessionOfAgent(agentId))
    return true
  }
}

extension Route {
  /// The section's own screen, whatever spot it is brought to.
  func isRoot(of section: AppSection) -> Bool {
    if case .widgets = self, section == .widgets { return true }
    return self == section.root
  }
}

extension Route {
  /// What a start composer lands on: the agent, a new worktree's session,
  /// whose agent joins as a tab once setup finishes, or a compare run's slots.
  init(_ started: StartComposerSheet.Started) {
    switch started {
    case .agent(let agent):
      self = .agent(id: agent.agentId, label: Labels.agentName(agent))
    case .session(let session) where session.compareGroup != nil:
      self = .compareRun(groupId: session.compareGroup?.id ?? "")
    case .session(let session):
      self = .session(id: session.id, label: SessionActivity.title(session), repoRoot: session.repoRoot)
    }
  }
}

extension Route {
  /// A proposal's "View run": the run, or the teammate conversation it came from.
  init(_ origin: ProposalOrigin, label: String) {
    switch origin {
    case .run(_, let runId): self = .run(id: runId, label: label)
    case .teammateThread(let teammateId, let threadId):
      self = .teammate(id: teammateId, page: .chat(threadId: threadId))
    }
  }
}
