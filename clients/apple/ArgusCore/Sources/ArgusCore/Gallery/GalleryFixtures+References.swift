import ArgusKit
import Foundation

/// An orchestrator's chat whose replies link two agents (one running, one failed), a PR, an issue, an open
/// and a closed GitHub issue (pills, no card), then three proposals and a session: every reference card,
/// shared by the Mac and iOS stories.
extension GalleryFixtures {
  static var referenceChat: [[String: Any]] {
    [
      user("r0", 1, "Where are we on the login bugs?"),
      assistant(
        "r1", 6,
        text: [
          """
          Two agents are on it. [Fix the login redirect loop](argus://sessions/gs-login/agents/ga-login) is still \
          working and has [#482](argus://pull-requests/acme/luma/482) up for review, which closes \
          [ARG-311](argus://issues/ARG-311). [Retry the flaky upload test](argus://sessions/gs-upload/agents/ga-upload) \
          failed: the simulator wouldn't boot, so I'll restart it once the login fix lands. It also covers \
          [#1204 Redirect loop on Safari](argus://external/issue?url=https%3A%2F%2Fgithub.com%2Facme%2Fluma%2Fissues%2F1204&state=open), \
          reported again after [#1187 Login loops forever](argus://external/issue?url=https%3A%2F%2Fgithub.com%2Facme%2Fluma%2Fissues%2F1187&state=closed).
          """
        ]),
      user("r2", 20, "Anything from the nightly sweep?"),
      assistant(
        "r3", 24,
        text: [
          """
          The sweep raised three: [Fix the merge crash](argus://inbox/proposals/p-crash), \
          [Delete 14 merged branches](argus://inbox/proposals/p-branch) and \
          [Delete stale build output](argus://inbox/proposals/p-paths). The crash fix overlaps \
          [Checkout redesign](argus://sessions/gs-checkout/agents), so start it after that one merges.
          """
        ]),
    ]
  }

  /// What each card looks up: the agents, the PR, the issue, the proposals and the session.
  static var referenceLookups: [String: String] {
    var fixtures = proposalLookups(["p-crash", "p-branch", "p-paths"])
    fixtures["\(RemoteMethod.agentsStatus.rawValue)?agent_id=ga-login"] = GalleryJSON.encode([
      "agent": referenceAgent("ga-login", session: "gs-login", title: "Fix the login redirect loop", status: "running")
    ])
    fixtures["\(RemoteMethod.agentsStatus.rawValue)?agent_id=ga-upload"] = GalleryJSON.encode([
      "agent": referenceAgent("ga-upload", session: "gs-upload", title: "Retry the flaky upload test", status: "error")
    ])
    fixtures[RemoteMethod.githubPullRequest.rawValue] = GalleryJSON.encode(["pull_request": phoneDetail(.draftConflicts)])
    fixtures[RemoteMethod.githubPullRequests.rawValue] = GalleryJSON.encode(["pull_requests": pullRequestList])
    fixtures[ArgusProtocol.Methods.LinearIssue.name] = GalleryJSON.encode(["issue": referenceIssue, "states": []])
    let checkout = session(
      "gs-checkout", branch: "argus/checkout-redesign", name: "Checkout redesign",
      extra: ["path": "/Users/dev/.argus/worktrees/Argus-argus-worktrees/slot-04", "description": ""])
    fixtures["\(ArgusProtocol.Commands.GetSession.name)?id=gs-checkout"] = GalleryJSON.encode(checkout)
    fixtures["\(RemoteMethod.sessionsGitStatus.rawValue)?session_id=gs-checkout"] = GalleryJSON.encode([
      "status": [
        "branch": "argus/checkout-redesign", "ahead": 3, "behind": 0, "dirty_count": 2, "stash_count": 0,
        "conflict_count": 0, "detached": false, "diff_additions": 184, "diff_deletions": 41,
      ]
    ])
    return fixtures
  }

  private static func referenceAgent(_ id: String, session: String, title: String, status: String) -> [String: Any] {
    [
      "agent_id": id, "session_id": session, "session_label": title, "project_name": "luma", "title": title,
      "status": status, "model": "claude-opus-5-5", "created_at": t(2), "last_activity_at": t(status == "error" ? 9 : 30),
      "runner_id": "claude-code",
    ]
  }

  private static var referenceIssue: [String: Any] {
    [
      "id": "iss-311", "identifier": "ARG-311", "title": "Signing in with SSO loops back to the login screen",
      "description": "", "url": "https://linear.app/acme/issue/ARG-311", "branchName": "arg-311-sso-login-loop",
      "state": ["id": "st-progress", "name": "In Progress", "type": "started", "position": 2, "color": "#f2c94c"],
      "priority": 1, "teamId": "t-arg", "teamKey": "ARG", "teamName": "Argus", "labels": ["Bug", "Auth"],
      "assignee": "Maya Chen", "pullRequestCount": 1, "createdAt": 1_764_000_000_000,
      "updatedAt": 1_765_500_000_000, "comments": [], "attachments": [], "children": [],
    ]
  }
}
