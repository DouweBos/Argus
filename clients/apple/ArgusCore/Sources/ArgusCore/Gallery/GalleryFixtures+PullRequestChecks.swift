import ArgusKit
import Foundation

/// #482's checks as the pull request screen lists them: running, queued, a deploy preview from outside
/// Actions, skipped bot workflows and passed jobs, each named by its workflow and event.
extension GalleryFixtures {
  /// The run the Checks tab's story opens, and its job.
  public static let pullRequestCheckRun = 9_301_000_001
  public static let pullRequestCheckJob = 25_330_600_003

  public static var pullRequestChecks: [String: String] {
    var fixtures = pullRequests
    fixtures[ArgusProtocol.Methods.ActionsChecksCard.name] = GalleryJSON.encode(["card": pullRequestChecksCard])
    return fixtures
  }

  private static var pullRequestChecksCard: [String: Any] {
    let now = Date()
    func row(
      _ id: Int, _ workflow: String?, _ name: String, _ status: String, started: Double?, took: Double? = nil,
      event: String? = "pull_request", description: String? = nil, url: String? = nil
    ) -> [String: Any] {
      let start = started.map { now.addingTimeInterval(-$0 * 60) }
      let actions = workflow != nil
      return [
        "id": "job:\(id)", "name": name, "status": status, "startedAt": start.map { $0.formatted(.iso8601) } ?? NSNull(),
        "completedAt": took.flatMap { t in start.map { $0.addingTimeInterval(t).formatted(.iso8601) } } ?? NSNull(),
        "step": NSNull(), "runId": actions ? pullRequestCheckRun : NSNull(),
        "jobId": actions ? 25_330_600_000 + id : NSNull(),
        "url": url ?? "https://github.com/acme/luma/actions/runs/\(pullRequestCheckRun)/job/\(25_330_600_000 + id)",
        "description": description ?? NSNull(), "workflow": workflow ?? NSNull(),
        "event": actions ? (event ?? NSNull()) : NSNull(),
      ]
    }
    return [
      "repo": "acme/luma", "number": PullRequestScenario.draftConflicts.number, "headSha": "4c1e9a0b2d7f",
      "sessionId": transcriptSession, "unavailable": NSNull(),
      "rows": [
        row(3, "Run tests", "test (node 24)", "in_progress", started: 7),
        row(4, "Run tests", "typecheck", "in_progress", started: 7),
        row(
          9, nil, "Vercel – luma-web", "in_progress", started: 6, description: "Building preview deployment",
          url: "https://vercel.com/acme/luma-web"),
        row(5, "Run tests", "e2e (chromium)", "queued", started: nil),
        row(6, "Claude", "Respond to @claude mentions", "skipped", started: 7, took: 1),
        row(7, "Claude", "Review pull request", "skipped", started: 7, took: 1),
        row(8, "Deploy", "Deploy Production to Cloudflare", "skipped", started: 7, took: 1),
        row(1, "Build", "build (macos-15)", "success", started: 12, took: 287),
        row(2, "Run tests", "lint", "success", started: 12, took: 51),
      ],
    ]
  }
}
