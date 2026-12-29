import Foundation

/// An `argus://` link in chat, drawn as a pill naming what it points at; tapping it navigates in-app.
public struct EntityLink: Hashable, Sendable {
  public enum Kind: String, Sendable, CaseIterable {
    case agent, session, automation, run, teammate, assistant, pullRequest, issue, proposal
    case blueprint, device, settings, usage, inbox, screen, commit, branch
    /// A custom widget, or the Widgets screen.
    case widget
    /// A GitHub Actions run: a live card, opened in a session's Actions route or on GitHub.
    case ciRun
    /// A GitHub or GitLab issue, which Argus has no screen for: opens `externalURL` in the browser.
    case externalIssue
  }

  /// The routing doc's path, query included: what the app's navigate hook takes.
  public let path: String
  public let kind: Kind

  /// Nil for anything but an `argus://` link to a route, to `/settings[/:page]`, to
  /// `/external/issue?url=<http(s) url>&state=`, or to `/actions/:owner/:repo/runs/:id`.
  public init?(url: URL) {
    guard url.scheme?.lowercased() == "argus" else { return nil }
    let path = ArgusRoute.path(ofDeepLink: url)
    if ArgusRoute.split(path).path == "/external/issue" {
      guard Self.external(path) != nil else { return nil }
      self.init(path: path, kind: .externalIssue)
    } else if Self.actionsRun(path) != nil {
      self.init(path: path, kind: .ciRun)
    } else if let route = ArgusRoute(path: path) {
      self.init(path: path, kind: Self.gitKind(of: route, path: path) ?? Self.kind(of: route))
    } else if path == "/settings" || path.hasPrefix("/settings/") {
      self.init(path: path, kind: .settings)
    } else {
      return nil
    }
  }

  /// A pull request pill's `?state=` (open, draft, merged, closed), for its state icon.
  public var pullRequestState: String? {
    kind == .pullRequest ? ArgusRoute.split(path).query["state"] : nil
  }

  /// Where an external link opens, in the browser rather than in-app; nil for in-app links.
  public var externalURL: URL? {
    kind == .externalIssue ? Self.external(path) : nil
  }

  /// An external issue pill's `?state=` (open, closed), for its icon.
  public var issueState: String? {
    kind == .externalIssue ? ArgusRoute.split(path).query["state"] : nil
  }

  /// `/actions/:owner/:repo/runs/:id`: a run named by its repository, which no route is.
  public static func actionsRun(_ path: String) -> (repo: String, runId: Int)? {
    let parts = ArgusRoute.split(path).path.split(separator: "/").map(String.init)
    guard parts.count == 5, parts[0] == "actions", parts[3] == "runs", parts[4].wholeMatch(of: /[0-9]+/) != nil,
      let id = Int(parts[4]), id > 0
    else { return nil }
    return ("\(parts[1])/\(parts[2])", id)
  }

  private static func external(_ path: String) -> URL? {
    guard let raw = ArgusRoute.split(path).query["url"], let url = URL(string: raw),
      let scheme = url.scheme?.lowercased(), scheme == "http" || scheme == "https", url.host?.isEmpty == false
    else { return nil }
    return url
  }

  public init?(string: String) {
    guard let url = URL(string: string) else { return nil }
    self.init(url: url)
  }

  /// A link to a route the app builds itself, such as a run a chat line started.
  public init(route: ArgusRoute) {
    self.init(path: route.path, kind: Self.kind(of: route))
  }

  init(path: String, kind: Kind) {
    self.path = path
    self.kind = kind
  }

  /// `/sessions/:s/git/history?commit=`, `/sessions/:s/git/branches/:b` and `/sessions/:s/git/actions?run=`.
  static func gitKind(of route: ArgusRoute, path: String) -> Kind? {
    switch route {
    case .sessionGit(_, .actions(run: .some, _)): .ciRun
    case .sessionGit(_, .branches(let name?)) where !name.isEmpty: .branch
    case .sessionGit(_, .history): ArgusRoute.split(path).query["commit"]?.isEmpty == false ? .commit : nil
    default: nil
    }
  }

  public static func kind(of route: ArgusRoute) -> Kind {
    switch route {
    case .session(_, let agentId): agentId == nil ? .session : .agent
    case .sessionGit, .sessionCode: .session
    case .automation(_, let runId): runId == nil ? .automation : .run
    case .quickRun(let runId): runId == nil ? .screen : .run
    case .automationSection, .automations, .upcomingRuns, .describeAutomation: .automation
    case .teammate, .teammates, .teammateGallery, .describeTeammate: .teammate
    case .assistant: .assistant
    case .pullRequest, .pullRequestGuide, .pullRequests: .pullRequest
    case .issues: .issue
    case .proposal: .proposal
    case .blueprint, .blueprints, .generateBlueprint, .newProject: .blueprint
    case .widgets: .widget
    case .device, .devices: .device
    case .usage, .usageModel, .usagePrices, .usageModels: .usage
    case .inbox: .inbox
    case .agents: .agent
    default: .screen
    }
  }
}
