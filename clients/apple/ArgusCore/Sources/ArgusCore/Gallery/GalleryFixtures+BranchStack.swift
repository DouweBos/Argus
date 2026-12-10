import ArgusKit
import Foundation

/// A four-layer branch stack held in one session: the third layer checked out, the second needing a restack
/// after its parent was amended, and the fourth on a parent whose pull request merged.
extension GalleryFixtures {
  public static var branchStackLayers: [[String: Any]] {
    [
    layer("feat/merge-protocol", parent: nil, commits: 2, pr: (478, "merged"), depth: 0),
    layer("feat/merge-host", parent: "feat/merge-protocol", commits: 3, pr: (479, "open"), health: ["needs_restack"], depth: 0),
    layer(GalleryGit.branch, parent: "feat/merge-host", commits: 3, pr: (482, "draft"), current: true, depth: 0),
    layer("feat/merge-ui", parent: GalleryGit.branch, commits: 4, health: ["parent_merged"], depth: 0),
    ]
  }

  private static func layer(
    _ branch: String, parent: String?, commits: Int, pr: (Int, String)? = nil, health: [String] = [],
    current: Bool = false, depth: Int
  ) -> [String: Any] {
    var json: [String: Any] = [
      "branch": branch, "tip": String(repeating: "a", count: 40), "base": String(repeating: "b", count: 40),
      "parent": parent ?? NSNull(), "commit_count": commits, "health": health, "is_current": current, "depth": depth,
      "pull_request": NSNull(),
    ]
    if let pr { json["pull_request"] = ["number": pr.0, "state": pr.1, "url": "https://github.com/acme/luma/pull/\(pr.0)"] }
    return json
  }

  /// The git screens' replies, with the worktree session's branch one layer of `branchStackLayers`.
  public static func gitBranchStack(sessionId: String, path: String = GalleryGit.repoRoot) -> [String: String] {
    var session = gitSession(sessionId, path: path)
    session["stack_layers"] = branchStackLayers.count
    return git(sessionId: sessionId, path: path).merging([
      RemoteMethod.sessionsList.rawValue: GalleryJSON.encode(["sessions": [session]]),
      ArgusProtocol.Commands.GetSession.name: GalleryJSON.encode(session),
      RemoteMethod.sessionsStack.rawValue: GalleryJSON.encode([
        "stack": ["trunk": "main", "layers": branchStackLayers]
      ]),
    ]) { _, new in new }
  }
}
