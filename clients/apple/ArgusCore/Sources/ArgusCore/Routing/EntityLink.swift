import Foundation

/// An `argus://` link in chat, drawn as a pill naming what it points at; tapping it navigates in-app.
public struct EntityLink: Hashable, Sendable {
  public enum Kind: String, Sendable, CaseIterable {
    case agent, session, automation, run, teammate, assistant, pullRequest, issue, proposal
    case blueprint, device, settings, usage, inbox, screen, commit, branch
  }

  /// The routing doc's path, query included: what the app's navigate hook takes.
  public let path: String
  public let kind: Kind

  /// Nil for anything but an `argus://` link to a route, or to `/settings[/:page]`.
  public init?(url: URL) {
    guard url.scheme?.lowercased() == "argus" else { return nil }
    let path = ArgusRoute.path(ofDeepLink: url)
    if let route = ArgusRoute(path: path) {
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

  public init?(string: String) {
    guard let url = URL(string: string) else { return nil }
    self.init(url: url)
  }

  init(path: String, kind: Kind) {
    self.path = path
    self.kind = kind
  }

  /// `/sessions/:s/git/history?commit=` and `/sessions/:s/git/branches/:b`.
  static func gitKind(of route: ArgusRoute, path: String) -> Kind? {
    switch route {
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
    case .device, .devices: .device
    case .usage, .usageModel, .usagePrices, .usageModels: .usage
    case .inbox: .inbox
    case .agents: .agent
    default: .screen
    }
  }
}
