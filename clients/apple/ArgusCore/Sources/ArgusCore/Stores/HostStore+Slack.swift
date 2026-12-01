import ArgusKit
import Foundation

/// Slack as the computer has it connected, one entry per workspace. Tokens,
/// owners and allowlists decide who runs agents here, so only this Mac's own
/// host changes them.
extension HostStore {
  public typealias SlackStatus = ArgusProtocol.SlackStatus
  public typealias SlackChannel = ArgusProtocol.SlackChannel

  /// Every workspace the computer knows, connected or not.
  public var slackWorkspaces: [SlackStatus] { slackOverview?.workspaces ?? [] }

  /// Some workspace's tokens are saved, whether or not its socket is up right now.
  public var slackConfigured: Bool { slackWorkspaces.contains { $0.configured } }

  /// The Mac asks its own host, which includes the claim codes; a phone gets the redacted status.
  public func loadSlackStatus() async {
    guard let backend else { return }
    do {
      if backend.kind == .local {
        slackOverview = try await backend.request(ArgusProtocol.Commands.SlackStatus.self, EmptyParams())
      } else {
        let result = try await backend.request(ArgusProtocol.Methods.SlackStatus.self, .init())
        slackOverview = Self.overview(status: result.status, workspaces: result.workspaces)
      }
    } catch {
      // An older computer has no Slack to offer.
      slackOverview = nil
    }
  }

  /// A computer from before several workspaces sends only `status`, possibly one never connected.
  static func overview(status: SlackStatus, workspaces: [SlackStatus]?) -> ArgusProtocol.SlackOverview {
    let known = status.configured || status.workspace != nil
    return .init(workspaces: workspaces ?? (known ? [status] : []))
  }

  /// A Settings command answered with the new overview.
  public func applySlackOverview(_ overview: ArgusProtocol.SlackOverview) {
    slackOverview = overview
  }

  /// Every connected workspace's channels, for the Mac's pickers; empty elsewhere or when Slack is down.
  public func slackChannels() async -> [SlackChannel] {
    guard let backend, backend.kind == .local, slackConfigured else { return [] }
    return (try? await backend.request(ArgusProtocol.Commands.SlackListChannels.self, EmptyParams())) ?? []
  }

  /// A mapping's project as the computer names it, or the folder name when it's gone.
  public func projectName(repoRoot: String) -> String {
    projects.first { $0.repoRoot == repoRoot }?.name ?? URL(fileURLWithPath: repoRoot).lastPathComponent
  }
}

/// "Messages without a handle go to": one choice per teammate, or a project session.
public enum SlackUntaggedChoice: Hashable, Sendable {
  /// A teammate; nil is the built-in front desk before it exists.
  case teammate(String?)
  case session

  /// What the workspace has now; a host from before the setting starts sessions.
  public init(_ status: ArgusProtocol.SlackStatus) {
    switch status.untaggedRoute {
    case .some(.teammate): self = .teammate(status.untaggedTeammateId)
    default: self = .session
    }
  }

  /// Whether the host knows this setting; older hosts don't send it.
  public static func isSupported(_ status: ArgusProtocol.SlackStatus) -> Bool {
    status.untaggedRoute != nil
  }

  /// A picker's options: every teammate, the front desk if it isn't one yet, then sessions.
  public static func options(
    teammates: [ArgusProtocol.Teammate], current: SlackUntaggedChoice
  ) -> [(choice: SlackUntaggedChoice, label: String)] {
    var out = teammates
      .sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
      .map { (choice: SlackUntaggedChoice.teammate($0.id), label: "\($0.name) · @\($0.handle)") }
    if case .teammate(let id) = current, id.map({ id in !teammates.contains { $0.id == id } }) ?? true {
      out.insert((choice: current, label: id == nil ? "Argus · @front-desk" : "A teammate that was removed"), at: 0)
    }
    out.append((choice: .session, label: "A project session"))
    return out
  }
}

extension HostStore {
  /// Who answers untagged messages in a workspace; a nil teammate is the front desk.
  public func setSlackUntaggedRoute(teamId: String, choice: SlackUntaggedChoice) async throws {
    guard let backend else { return }
    let route: ArgusProtocol.SlackUntaggedRoute
    let teammateId: String?
    switch choice {
    case .teammate(let id): (route, teammateId) = (.teammate, id)
    case .session: (route, teammateId) = (.session, nil)
    }
    if backend.kind == .local {
      slackOverview = try await backend.request(
        ArgusProtocol.Commands.SlackSetUntaggedRoute.self,
        .init(teamId: teamId, route: route, teammateId: teammateId))
    } else {
      let result = try await backend.request(
        ArgusProtocol.Methods.SlackSetUntaggedRoute.self,
        .init(teamId: teamId, route: route, teammateId: teammateId))
      slackOverview = Self.overview(status: result.status, workspaces: result.workspaces)
    }
  }
}
