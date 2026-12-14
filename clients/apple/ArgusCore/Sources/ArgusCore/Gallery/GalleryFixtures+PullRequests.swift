import ArgusKit
import Foundation

/// Pull requests across a few repositories (one a GitLab merge request), in every review state, and one in
/// full: the phone's `github.*` replies and the Mac's `get_pull_request_*`.
extension GalleryFixtures {
  static func iso(daysAgo: Double) -> String {
    ISO8601DateFormatter().string(from: Date().addingTimeInterval(-daysAgo * 86_400))
  }

  /// `(number, repo, title, author, draft, decision, head, reasons, days ago)`.
  private static let pullRequestRows:
    [(Int, String, String, String, Bool, String?, String, [String], Double)] = [
      (482, "acme/luma", "Pick a merge strategy per project", "argus-agent", false, "REVIEW_REQUIRED",
        GalleryGit.branch, ["author"], 0.1),
      (479, "acme/luma", "Debounce terminal resize events while the window drags", "jonas-weber", false, nil,
        "fix/terminal-resize-flicker", ["reviewer"], 0.4),
      (1203, "acme/conductor",
        "Stream simulator logs over the gateway without dropping frames on slow or metered networks",
        "priya-raman", false, "REVIEW_REQUIRED", "priya/stream-sim-logs", ["team"], 1),
      (470, "acme/luma", "Move the diff parser into its own module", "maya-chen", false, "CHANGES_REQUESTED",
        "argus/move-the-diff-parser-into-its-own-module-with-tests-and-docs", ["author"], 2),
      (88, "acme/site", "Publish the routing docs", "maya-chen", false, "APPROVED", "docs/routing", ["author"], 3),
      (465, "acme/luma", "Pair over Bluetooth when the phone and Mac share no network", "maya-chen", true, nil,
        "maya/bluetooth-pairing", ["author"], 6),
      (301, "acme/grove", "Fix rebase todo parsing with empty lines", "sam-okafor", false, "REVIEW_REQUIRED",
        "fix/rebase-todo", ["mentioned", "commenter"], 9),
      // A GitLab merge request in nested groups.
      (57, "acme/platform/billing", "Retry failed invoice webhooks with backoff", "lena-fischer", false, "APPROVED",
        "lena/webhook-retries", ["reviewer"], 0.7),
    ]

  public static var pullRequestList: [[String: Any]] {
    pullRequestRows.map { number, repo, title, author, draft, decision, head, reasons, days in
      var row: [String: Any] = [
        "number": number, "title": title, "repo": repo,
        "repo_root": "/Users/dev/Projects/\(repo.split(separator: "/").last ?? "")",
        "author": author, "is_draft": draft, "head_ref": head, "base_ref": "main",
        // Nested groups only exist on GitLab.
        "url": repo.split(separator: "/").count > 2
          ? "https://gitlab.com/\(repo)/-/merge_requests/\(number)" : "https://github.com/\(repo)/pull/\(number)", "updated_at": iso(daysAgo: days), "reasons": reasons,
      ]
      if let decision { row["review_decision"] = decision }
      return row
    }
  }

  /// What both apps read for the PR list, `#482` in full (a draft with conflicts), and its diff.
  public static var pullRequests: [String: String] {
    [
      RemoteMethod.sessionsList.rawValue: GalleryJSON.encode(["sessions": []]),
      RemoteMethod.githubPullRequests.rawValue: GalleryJSON.encode(["pull_requests": pullRequestList]),
      RemoteMethod.githubPullRequest.rawValue: GalleryJSON.encode(["pull_request": phoneDetail(.draftConflicts)]),
      ArgusProtocol.Commands.GetPullRequestDetail.name: GalleryJSON.encode(macDetail(.draftConflicts)),
      ArgusProtocol.Commands.GetPullRequestDiff.name: jsonString(GalleryGit.workingDiff),
      RemoteMethod.githubPullRequestDiff.rawValue: GalleryJSON.encode(["diff": GalleryGit.workingDiff]),
      RemoteMethod.githubPullRequestViewedFiles.rawValue: GalleryJSON.encode(["files": viewedFiles]),
      RemoteMethod.githubMarkPullRequestVisited.rawValue: GalleryJSON.encode([:] as [String: Any]),
      RemoteMethod.githubEditPullRequestBody.rawValue: GalleryJSON.encode(["accepted": true]),
      ArgusProtocol.Commands.GhPrEditBody.name: "null",
    ]
  }

  /// Review half done: one file viewed, one pushed to since.
  public static let viewedFiles: [[String: String]] = [
    ["path": "README.md", "state": "viewed"],
    ["path": "src/session/merge.ts", "state": "changed"],
  ]

  /// A bare JSON string, as a command answering `String` replies.
  private static func jsonString(_ text: String) -> String {
    (try? JSONEncoder().encode(text)).flatMap { String(data: $0, encoding: .utf8) } ?? "\"\""
  }
}
