import ArgusKit
import Foundation

/// Paths as `docs/routing.md` spells them, for deep links (`argus://…`) and
/// `ARGUS_DEV_ROUTE`, parsed the way Electron's `parseRoute` reads them.
extension ArgusRoute {
  public init?(path raw: String) {
    let (path, query) = Self.split(raw)
    let parts = path.split(separator: "/").map { $0.removingPercentEncoding ?? String($0) }
    switch (parts.first, parts.count) {
    case (nil, _): self = .home
    case ("agents", 1): self = .agents
    case ("runtimes", 1): self = .runtimes
    case ("devices", 1): self = .devices
    case ("devices", 3): self = .device(platform: parts[1], deviceKey: parts[2])
    case ("inbox", 1):
      self = .inbox(
        InboxFilter(automationId: query["automation"].flatMap(\.nonEmpty), project: query["project"].flatMap(\.nonEmpty)))
    case ("inbox", 3) where parts[1] == "proposals": self = .proposal(id: parts[2])
    case ("notifications", 1): self = .notifications
    case ("sessions", 2) where parts[1] == "archived": self = .archivedSessions
    case ("usage", 1): self = .usage(.limits)
    case ("usage", 2) where parts[1] == "prices": self = .usagePrices
    case ("usage", 2) where parts[1] == "models": self = .usageModels
    case ("usage", 5) where parts[2] == "models":
      guard let tab = UsageTab(rawValue: parts[1]), tab != .limits else { return nil }
      self = .usageModel(tab, runner: parts[3], model: parts[4], range: Self.usageRange(query["range"]))
    case ("usage", 2):
      // An unknown tab falls back to limits, as in Electron.
      let tab = UsageTab(rawValue: parts[1]) ?? .limits
      self = .usage(tab, range: tab == .limits ? nil : Self.usageRange(query["range"]))
    case ("compare", 2): self = .compareRun(groupId: parts[1])
    case ("pull-requests", 1): self = .pullRequests
    case ("issues", 1...3):
      // Electron's `/issues[/<scope>][/<IDENTIFIER>]`, and `/issues/search[/<IDENTIFIER>]?q=`;
      // a search without a term is the bare list.
      let second = parts.dropFirst().first
      let searching = second == Self.issueSearchSegment
      let scope = ArgusProtocol.LinearIssueScope.all.first { $0.rawValue == second }
      let rest = parts.dropFirst(scope == nil && !searching ? 1 : 2)
      guard rest.count <= 1 else { return nil }
      self = .issues(
        scope: scope ?? .assigned, issue: rest.first,
        query: searching ? LinearIssuesModel.term(query["q"]) : nil)
    case ("design", 1):
      guard let url = query["url"].flatMap(\.nonEmpty) else { return nil }
      self = .design(url: url, sessionId: query["session"].flatMap(\.nonEmpty))
    case ("pull-requests", 5...) where parts.last == "guide":
      // A GitLab project can sit in nested groups: `/pull-requests/group/sub/project/12/guide`.
      guard let number = Int(parts[parts.count - 2]) else { return nil }
      self = .pullRequestGuide(repo: parts.dropFirst().dropLast(2).joined(separator: "/"), number: number)
    case ("pull-requests", 4...):
      // A GitLab project can sit in nested groups: `/pull-requests/group/sub/project/12`.
      guard let last = parts.last, let number = Int(last) else { return nil }
      // An unknown tab is the Overview.
      let tab = query["tab"].flatMap(PullRequestTab.init(rawValue:))
      let run = tab == .checks ? query["run"].flatMap(Int.init).flatMap { $0 > 0 ? $0 : nil } : nil
      self = .pullRequest(
        repo: parts.dropFirst().dropLast().joined(separator: "/"), number: number, tab: tab, run: run,
        job: run == nil ? nil : query["job"].flatMap(Int.init).flatMap { $0 > 0 ? $0 : nil })
    case ("projects", 2) where parts[1] == "clone": self = .cloneRepository
    case ("widgets", 1): self = .widgets()
    case ("widgets", 2) where parts[1] == WidgetsFocus.templatesSegment: self = .widgets(focus: .templates)
    case ("widgets", 2): self = .widgets(focus: .widget(id: parts[1]))
    case ("skills", 1): self = .skills
    case ("skills", 2) where parts[1] == "install": self = .installSkill(url: query["url"].flatMap(\.nonEmpty))
    case ("blueprints", 1): self = .blueprints
    case ("blueprints", 2) where parts[1] == "new": self = .blueprint(id: nil)
    case ("blueprints", 2) where parts[1] == "generate": self = .generateBlueprint
    case ("blueprints", 2) where parts[1] == "new-project":
      self = .newProject(blueprintId: query["blueprint"].flatMap(\.nonEmpty))
    case ("blueprints", 2): self = .blueprint(id: parts[1])
    case ("teammates", 1): self = .teammates
    case ("assistant", 1): self = .assistant
    case ("teammates", 2) where parts[1] == "gallery": self = .teammateGallery
    case ("teammates", 2): self = .teammate(id: parts[1])
    case ("teammates", 3) where parts[1] == "gallery" && parts[2] == "describe": self = .describeTeammate
    case ("teammates", 3):
      guard let page = ([.overview] + TeammatePage.settings).first(where: { $0.segment == parts[2] }) else { return nil }
      self = .teammate(id: parts[1], page: page)
    case ("teammates", 4) where parts[2] == "threads":
      self = .teammate(id: parts[1], page: .chat(threadId: parts[3], messageId: query["message"].flatMap(\.nonEmpty)))
    case ("automations", 1): self = .automations
    case ("automations", 2) where parts[1] == "quick": self = .quickRun(runId: nil)
    case ("automations", 2) where parts[1] == "describe": self = .describeAutomation
    case ("automations", 2) where parts[1] == "upcoming": self = .upcomingRuns
    case ("automations", 4) where parts[1] == "quick" && parts[2] == "runs":
      self = .quickRun(runId: parts[3])
    case ("automations", 2): self = .automation(id: parts[1], runId: nil)
    case ("automations", 4) where parts[2] == "runs": self = .automation(id: parts[1], runId: parts[3])
    case ("automations", 3):
      guard let section = AutomationSection(segment: parts[2]) else { return nil }
      self = .automationSection(id: parts[1], section: section)
    // A session's home is gone; old links land on its agents.
    case ("sessions", 2): self = .session(id: parts[1], agentId: nil)
    case ("sessions", 3...) where parts[2] == "home": self = .session(id: parts[1], agentId: nil)
    case ("sessions", 3...) where parts[2] == "agents":
      self = .session(id: parts[1], agentId: parts.count > 3 ? parts[3] : nil)
    case ("sessions", 3...) where parts[2] == "git":
      guard let view = GitRoute(segments: Array(parts.dropFirst(3)), query: query) else { return nil }
      self = .sessionGit(id: parts[1], view: view)
    case ("sessions", 3) where parts[2] == "code":
      let path = query["path"].flatMap(\.nonEmpty)
      self = .sessionCode(id: parts[1], path: path, line: path == nil ? nil : query["line"].flatMap { Int($0) })
    default: return nil
    }
  }

  /// `argus://sessions/abc/agents` → `/sessions/abc/agents`, as Electron reads it.
  public init?(deepLink url: URL) {
    guard url.scheme == "argus" else { return nil }
    self.init(path: Self.path(ofDeepLink: url))
  }

  public static func path(ofDeepLink url: URL) -> String {
    let query = url.query(percentEncoded: true).map { "?\($0)" } ?? ""
    return "/" + (url.host(percentEncoded: true) ?? "") + url.path(percentEncoded: true) + query
  }

  /// The path this route is at, without `?host=`; `init(path:)` reads it back.
  public var path: String {
    switch self {
    case .home: "/"
    case .agents: "/agents"
    case .runtimes: "/runtimes"
    case .devices: "/devices"
    case .device(let platform, let key): "/devices/\(Self.encode(platform))/\(Self.encode(key))"
    case .inbox(let filter): "/inbox" + Self.query([("automation", filter.automationId), ("project", filter.project)])
    case .proposal(let id): "/inbox/proposals/\(Self.encode(id))"
    case .notifications: "/notifications"
    case .archivedSessions: "/sessions/archived"
    case .usage(let tab, let range): pattern + Self.query([("range", tab == .limits ? nil : range?.rawValue)])
    case .usageModel(let tab, let runner, let model, let range):
      "/usage/\(tab.rawValue)/models/\(Self.encode(runner))/\(Self.encode(model))"
        + Self.query([("range", range?.rawValue)])
    case .usagePrices: "/usage/prices"
    case .usageModels: "/usage/models"
    case .compareRun(let groupId): "/compare/\(Self.encode(groupId))"
    case .pullRequests: "/pull-requests"
    case .pullRequest(let repo, let number, let tab, let run, let job):
      "/pull-requests/\(repo)/\(number)"
        + Self.query([
          ("tab", tab?.rawValue), ("run", tab == .checks ? run.map(String.init) : nil),
          ("job", tab == .checks && run != nil ? job.map(String.init) : nil),
        ])
    case .pullRequestGuide(let repo, let number): "/pull-requests/\(repo)/\(number)/guide"
    case .issues(let scope, let issue, let query):
      Self.issuesBase(scope: scope, query: query) + (issue.map { "/\(Self.encode($0))" } ?? "")
        + Self.query([("q", query)])
    case .design(let url, let sessionId): "/design" + Self.query([("url", url), ("session", sessionId)])
    case .blueprints: "/blueprints"
    case .blueprint(let id): "/blueprints/" + (id.map(Self.encode) ?? "new")
    case .generateBlueprint: "/blueprints/generate"
    case .newProject(let blueprintId): "/blueprints/new-project" + Self.query([("blueprint", blueprintId)])
    case .cloneRepository: "/projects/clone"
    case .widgets(let focus):
      switch focus {
      case nil: "/widgets"
      case .templates: "/widgets/\(WidgetsFocus.templatesSegment)"
      case .widget(let id): "/widgets/\(Self.encode(id))"
      }
    case .skills: "/skills"
    case .installSkill(let url): "/skills/install" + Self.query([("url", url)])
    case .teammates: "/teammates"
    case .assistant: "/assistant"
    case .teammateGallery: "/teammates/gallery"
    case .describeTeammate: "/teammates/gallery/describe"
    case .teammate(let id, let page): "/teammates/\(Self.encode(id))" + Self.teammateSuffix(page)
    case .automations: "/automations"
    case .quickRun(let runId): runId.map { "/automations/quick/runs/\(Self.encode($0))" } ?? "/automations/quick"
    case .describeAutomation: "/automations/describe"
    case .upcomingRuns: "/automations/upcoming"
    case .automation(let id, let runId):
      "/automations/\(Self.encode(id))" + (runId.map { "/runs/\(Self.encode($0))" } ?? "")
    case .automationSection(let id, let section): "/automations/\(Self.encode(id))/\(section.rawValue)"
    case .session(let id, let agentId):
      "/sessions/\(Self.encode(id))/agents" + (agentId.map { "/\(Self.encode($0))" } ?? "")
    case .sessionGit(let id, let view): "/sessions/\(Self.encode(id))/git/\(view.pathSuffix)"
    case .sessionCode(let id, let path, let line):
      "/sessions/\(Self.encode(id))/code" + Self.query([("path", path), ("line", path == nil ? nil : line.map(String.init))])
    }
  }

  /// A known range other than the default; anything else reads as the default.
  public static func usageRange(_ raw: String?) -> ArgusProtocol.UsageRange? {
    guard let range = raw.map(ArgusProtocol.UsageRange.init(rawValue:)),
      ArgusProtocol.UsageRange.all.contains(range), range != .default
    else { return nil }
    return range
  }

  /// `?a=1&b=2` from the items that have a value; empty when none do.
  public static func query(_ items: [(String, String?)]) -> String {
    var components = URLComponents()
    components.queryItems = items.compactMap { name, value in value.map { URLQueryItem(name: name, value: $0) } }
    return components.percentEncodedQuery.map { $0.isEmpty ? "" : "?\($0)" } ?? ""
  }

  static func teammateSuffix(_ page: TeammatePage) -> String {
    switch page {
    case .chat(let threadId, let messageId):
      threadId.map { "/threads/\(encode($0))" + query([("message", messageId)]) } ?? ""
    default: "/" + (page.segment ?? "")
    }
  }

  public static func encode(_ segment: String) -> String {
    var allowed = CharacterSet.urlPathAllowed
    allowed.remove(charactersIn: "/?#&=")
    return segment.addingPercentEncoding(withAllowedCharacters: allowed) ?? segment
  }

  /// The path and its query items; a malformed query reads as none.
  public static func split(_ raw: String) -> (path: String, query: [String: String]) {
    let pieces = raw.split(separator: "?", maxSplits: 1, omittingEmptySubsequences: false)
    let path = pieces.first.map(String.init) ?? raw
    guard pieces.count > 1 else { return (path, [:]) }
    var query: [String: String] = [:]
    for item in URLComponents(string: "?" + pieces[1])?.queryItems ?? [] where query[item.name] == nil {
      query[item.name] = item.value ?? ""
    }
    return (path, query)
  }
}

/// A route plus the machine it reads from: `?host=<id>` on any path, as in
/// Electron's router. Nil host is the local one (`Hosts.local`).
public struct ArgusLocation: Hashable, Sendable {
  public var route: ArgusRoute
  public var host: HostId?

  public init(route: ArgusRoute, host: HostId? = nil) {
    self.route = route
    self.host = host == Hosts.local ? nil : host
  }

  public init?(path raw: String) {
    guard let route = ArgusRoute(path: raw) else { return nil }
    let host = ArgusRoute.split(raw).query["host"]
    self.init(route: route, host: host?.isEmpty == false ? host : nil)
  }

  public init?(deepLink url: URL) {
    guard url.scheme == "argus" else { return nil }
    self.init(path: ArgusRoute.path(ofDeepLink: url))
  }

  public var path: String {
    let base = route.path
    guard let host else { return base }
    let item = "host=\(ArgusRoute.encode(host))"
    return base + (base.contains("?") ? "&" : "?") + item
  }
}

extension GitRoute {
  /// `/git/<segments>?<query>`: the sub-view, a ref name for `branches`/`tags`
  /// (encoded as one segment, or spread over several when a link didn't), and
  /// the query arguments of `compare`, `blame` and `interactive-rebase`.
  /// Bare `/git` is the working copy, as Electron's default sub-view.
  public init?(segments: [String], query: [String: String]) {
    let rest = segments.dropFirst().joined(separator: "/")
    let ref = rest.isEmpty ? nil : rest
    switch segments.first {
    case nil, "working": self = .working
    case "branch": self = .branch
    case "history": self = .history
    case "stashes": self = .stashes
    case "reflog": self = .reflog
    case "conflicts": self = .conflicts
    case "branches": self = .branches(ref)
    case "tags": self = ref.map { .tags($0) } ?? .history
    case "submodules": self = .submodules
    case "bisect": self = .bisect
    case "hooks": self = .hooks
    case "compare": self = .compare(left: query["left"] ?? "", right: query["right"] ?? "")
    case "blame": self = .blame(path: query["path"].flatMap(\.nonEmpty), ref: query["ref"].flatMap(\.nonEmpty))
    case "settings": self = .settings
    case "pull-requests": self = .pullRequests
    case "actions" where segments.dropFirst().first == "workflow-file":
      self = .actionsWorkflowFile(path: query["path"] ?? "", ref: query["ref"] ?? "")
    case "actions":
      // A job is only open inside its run.
      let run = query["run"].flatMap { Int($0) }
      self = .actions(run: run, job: run == nil ? nil : query["job"].flatMap { Int($0) })
    case "branches-review": self = .branchesReview
    case "interactive-rebase": self = .interactiveRebase(from: query["from"] ?? "")
    case "guide": self = .guide
    case "timeline": self = .timeline(turn: query["turn"].flatMap(\.nonEmpty))
    default: return nil
    }
  }

  /// What follows `/git/` in a path, query included.
  public var pathSuffix: String {
    let query = ArgusRoute.query
    switch self {
    case .branches(let name?): return "branches/\(ArgusRoute.encode(name))"
    case .tags(let name): return "tags/\(ArgusRoute.encode(name))"
    case .compare(let left, let right): return "compare" + query([("left", left), ("right", right)])
    case .blame(let path, let ref): return "blame" + query([("path", path), ("ref", ref)])
    case .interactiveRebase(let from): return "interactive-rebase" + query([("from", from)])
    case .timeline(let turn): return "timeline" + query([("turn", turn)])
    case .actions(let run, let job):
      return "actions" + query([("run", run.map(String.init)), ("job", run == nil ? nil : job.map(String.init))])
    case .actionsWorkflowFile(let path, let ref):
      return "actions/workflow-file" + query([("path", path), ("ref", ref)])
    default: return segment
    }
  }
}

extension String {
  fileprivate var nonEmpty: String? { isEmpty ? nil : self }
}
