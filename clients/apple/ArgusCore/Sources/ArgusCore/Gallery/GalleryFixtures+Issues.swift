import ArgusKit
import Foundation

/// A Linear issue and a connected Linear, for the start-from-issue stories on both platforms.
extension GalleryFixtures {
  public static var linearIssue: HostStore.LinearIssue {
    let json: [String: Any] = [
      "id": "iss-273", "identifier": "ENGAGE-273", "title": "Show a skeleton while the Watchlist tab first loads",
      "description": "", "url": "https://linear.app/acme/issue/ENGAGE-273",
      "branchName": "engage-273-watchlist-skeleton",
      "state": ["id": "st-todo", "name": "Todo", "type": "unstarted", "position": 1],
      "priority": 2, "teamId": "t-engage", "teamKey": "ENGAGE", "teamName": "Engage", "labels": ["iOS"],
      "pullRequestCount": 0, "createdAt": 1_762_000_000_000, "updatedAt": 1_762_800_000_000,
    ]
    return try! ProtocolCodec.decoder.decode(HostStore.LinearIssue.self, from: Data(GalleryJSON.encode(json).utf8))
  }

  public static var githubIssue: ArgusProtocol.GithubIssue {
    .init(
      number: 412, title: "Crash when opening a shared watchlist link", url: "https://github.com/acme/app/issues/412",
      labels: ["bug", "ios"], author: "mira", updatedAt: "2026-11-30T09:12:00Z")
  }

  /// `home` plus a connected Linear and a project on GitHub, so both issue sources show.
  public static var homeWithLinear: [String: String] {
    home.merging([
      RemoteMethod.integrationsList.rawValue: GalleryJSON.encode([
        "integrations": [["id": "linear", "connected": true, "needsReauth": false, "oauthAvailable": true]]
      ]),
      ArgusProtocol.Methods.GithubIssues.name: GalleryJSON.encode([
        "available": true,
        "issues": [[
          "number": 412, "title": "Crash when opening a shared watchlist link",
          "url": "https://github.com/acme/app/issues/412", "labels": ["bug", "ios"], "author": "mira",
          "updatedAt": "2026-11-30T09:12:00Z",
        ]],
      ]),
    ]) { _, new in new }
  }

  /// Linear connected and the Argus project on GitHub, as the issue picker asks.
  @MainActor public static func loadIssueSources(_ host: HostStore) async {
    await host.loadIntegrations()
    await host.loadGithubIssueAvailability(repoRoot: argusRoot)
  }
}

extension GalleryFixtures {
  /// A running agent with its models and the runners, as the composer's model pill reads them.
  @MainActor public static func loadModelPill(_ host: HostStore) async {
    await host.loadRunners()
    await host.loadAgentStatus(agentId: transcriptAgent)
    await host.loadCapabilities(agentId: transcriptAgent)
  }
}
