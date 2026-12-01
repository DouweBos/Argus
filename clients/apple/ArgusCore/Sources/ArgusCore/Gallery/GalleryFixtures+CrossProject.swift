import ArgusKit
import Foundation

/// A cross-project session: luma's worktree spanning Argus and conductor on the
/// same branch, one linked repo with its pull request merged and one still setting up.
extension GalleryFixtures {
  public static let crossProjectRepoRoots = [root("Argus"), root("conductor")]

  /// `git(sessionId:path:)`, with the worktree session spanning two more repositories.
  public static func crossProjectGit(sessionId: String, path: String = GalleryGit.repoRoot) -> [String: String] {
    var fixtures = git(sessionId: sessionId, path: path)
    var primary = gitSession(sessionId, path: path)
    primary["linked_repos"] = [
      ["session_id": "xp-argus", "repo_root": root("Argus"), "branch": GalleryGit.branch],
      ["session_id": "xp-conductor", "repo_root": root("conductor"), "branch": GalleryGit.branch],
    ]
    fixtures[RemoteMethod.sessionsList.rawValue] = GalleryJSON.encode(["sessions": [primary]])
    let linked: [(String, String, String, (Int, String)?)] = [
      ("xp-argus", "Argus", "ready", (431, "merged")),
      ("xp-conductor", "conductor", "initializing", nil),
    ]
    for (id, repo, status, pr) in linked {
      let member = session(
        id, repo: repo, branch: GalleryGit.branch, name: "Merge strategy", status: status, pr: pr,
        extra: ["cross_project_of": sessionId])
      fixtures["\(RemoteMethod.sessionsList.rawValue)?repo_root=\(root(repo))"] = GalleryJSON.encode([
        "sessions": [member]
      ])
    }
    return fixtures
  }

  /// A composer's fixtures with an Argus worktree session that links react-native-client and conductor.
  public static var crossProjectOffer: [String: String] {
    composer.merging([
      "\(RemoteMethod.sessionsList.rawValue)?repo_root=\(argusRoot)": GalleryJSON.encode([
        "sessions": [session("s-xp", branch: "shared-auth-tokens", name: "Share auth tokens with the app")]
      ])
    ]) { _, new in new }
  }

  public static let crossProjectOfferSession = "s-xp"
  public static var crossProjectOfferLinked: [String] { [root("react-native-client"), root("conductor")] }

  /// Every repository the cross-project fixtures list, loaded into the store.
  @MainActor
  public static func loadCrossProject(_ host: HostStore) async {
    for repoRoot in [GalleryGit.repoRoot] + crossProjectRepoRoots { await host.loadSessions(repoRoot: repoRoot) }
  }
}

/// A cross-project session's context card: Argus spanning react-native-client
/// (three commits to push) and conductor (two files in conflict with main).
extension GalleryFixtures {
  public static let crossProjectCardSession = "s-xp-card"
  static let crossProjectCardBranch = "shared-auth-tokens"

  private static var crossProjectCardPrimaryJSON: [String: Any] {
    session(
      crossProjectCardSession, branch: crossProjectCardBranch, name: "Share auth tokens with the app",
      extra: [
        "linked_repos": [
          ["session_id": "xp-card-rn", "repo_root": root("react-native-client"), "branch": crossProjectCardBranch],
          ["session_id": "xp-card-conductor", "repo_root": root("conductor"), "branch": crossProjectCardBranch],
        ]
      ])
  }

  public static var crossProjectCardPrimary: RemoteSession {
    try! ProtocolCodec.decoder.decode(
      RemoteSession.self, from: Data(GalleryJSON.encode(crossProjectCardPrimaryJSON).utf8))
  }

  public static var crossProjectCard: [String: String] {
    var fixtures = home
    let list = RemoteMethod.sessionsList.rawValue
    fixtures["\(list)?repo_root=\(argusRoot)"] = GalleryJSON.encode([
      "sessions": argusSessions + [crossProjectCardPrimaryJSON]
    ])
    for (id, repo) in [("xp-card-rn", "react-native-client"), ("xp-card-conductor", "conductor")] {
      let member = session(
        id, repo: repo, branch: crossProjectCardBranch, name: "Share auth tokens with the app",
        extra: ["cross_project_of": crossProjectCardSession])
      fixtures["\(list)?repo_root=\(root(repo))"] = GalleryJSON.encode([
        "sessions": [session("\(repo)-root", repo: repo, branch: "main", kind: "project_root"), member]
      ])
    }
    func status(ahead: Int, dirty: Int = 0, conflicts: Int = 0, add: Int, del: Int) -> String {
      GalleryJSON.encode([
        "status": [
          "branch": crossProjectCardBranch, "ahead": ahead, "behind": 0, "dirty_count": dirty, "stash_count": 0,
          "conflict_count": conflicts, "detached": false, "diff_additions": add, "diff_deletions": del,
          "upstream": "origin/\(crossProjectCardBranch)",
        ]
      ])
    }
    let git = RemoteMethod.sessionsGitStatus.rawValue
    fixtures["\(git)?session_id=\(crossProjectCardSession)"] = status(ahead: 0, dirty: 2, add: 86, del: 14)
    fixtures["\(git)?session_id=xp-card-rn"] = status(ahead: 3, add: 142, del: 27)
    fixtures["\(git)?session_id=xp-card-conductor"] = status(ahead: 1, conflicts: 2, add: 38, del: 9)
    fixtures["\(RemoteMethod.sessionsMergeConflicts.rawValue)?session_id=xp-card-conductor"] = GalleryJSON.encode([
      "files": ["src/auth/token.ts", "src/server/session.ts"]
    ])
    return fixtures
  }
}
