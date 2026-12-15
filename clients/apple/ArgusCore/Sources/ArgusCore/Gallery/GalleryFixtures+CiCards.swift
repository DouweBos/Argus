import ArgusKit
import Foundation

/// Live Actions cards in chat, in every state: a run queued, running, passed, failed on its second
/// attempt, cancelled, unreadable without `gh` or not found, and a pull request's pending and failing
/// checks with a deploy preview from outside Actions. Shared by the Mac and iOS stories.
extension GalleryFixtures {
  public enum CiCardState: Int, CaseIterable, Sendable {
    case queued = 9_201_000_001
    case inProgress = 9_201_000_002
    case success = 9_201_000_003
    case failure = 9_201_000_004
    case cancelled = 9_201_000_005
    case noGh = 9_201_000_006
    case notFound = 9_201_000_007
  }

  /// `actions.run_card` per run, `actions.checks_card` for #482, and the pull request it belongs to.
  public static var ciCards: [String: String] {
    var fixtures = pullRequests(.draftConflicts)
    for state in CiCardState.allCases {
      fixtures["\(ArgusProtocol.Methods.ActionsRunCard.name)?run_id=\(state.rawValue)"] = GalleryJSON.encode([
        "card": ciRunCard(state)
      ])
    }
    fixtures[ArgusProtocol.Methods.ActionsChecksCard.name] = GalleryJSON.encode(["card": ciChecksCard])
    return fixtures
  }

  /// A running card, for the story that shows one whose reads stopped landing.
  public static var ciStaleCard: ArgusProtocol.CiRunCard {
    try! ProtocolCodec.decoder.decode(
      ArgusProtocol.CiRunCard.self, from: Data(GalleryJSON.encode(ciRunCard(.inProgress, ago: 9 * 60)).utf8))
  }

  /// An agent's `gh run watch` of the running card's run.
  public static var ciWatchCall: RemoteToolCall {
    let raw = call(
      "w1", "Bash",
      [
        "command": "gh run watch \(CiCardState.inProgress.rawValue) --exit-status",
        "description": "Watch CI on the pull request",
      ],
      output: "Refreshing run status every 3 seconds. Press Ctrl+C to quit.", status: "running")
    return try! JSONDecoder().decode(RemoteToolCall.self, from: Data(GalleryJSON.encode(raw).utf8))
  }

  private static func ciRunCard(_ state: CiCardState, ago: TimeInterval = 4 * 60) -> [String: Any] {
    let base: [String: Any] = ["repo": "acme/luma", "sessionId": transcriptSession]
    switch state {
    case .noGh:
      return base.merging(["run": NSNull(), "rows": [], "unavailable": "no_gh"]) { $1 }
    case .notFound:
      return base.merging(["run": NSNull(), "rows": [], "unavailable": "not_found", "sessionId": NSNull()]) { $1 }
    default:
      break
    }
    let status: String
    let workflow: String
    let title: String
    var attempt = 1
    var rows: [[String: Any]]
    let started = Date().addingTimeInterval(-ago)
    switch state {
    case .queued:
      (status, workflow, title) = ("queued", "E2E", "Pick a merge strategy per project")
      rows = []
    case .inProgress:
      (status, workflow, title) = ("in_progress", "CI", "Pick a merge strategy per project")
      rows = [
        ciRow(1, "Unit tests (node 24)", "in_progress", started, nil, step: ("pnpm test", 4, 6)),
        ciRow(2, "Build web client", "in_progress", started.addingTimeInterval(20), nil, step: ("pnpm build", 4, 5)),
        ciRow(3, "Swift tests", "queued", nil, nil),
        ciRow(4, "Typecheck", "success", started, 96),
        ciRow(5, "Lint", "success", started, 51),
        ciRow(6, "Prettier", "success", started, 22),
        ciRow(7, "Import cycles", "skipped", nil, nil),
      ]
    case .success:
      (status, workflow, title) = ("success", "CI", "chore(deps): bump vite to 7.1.4")
      rows = ["Typecheck", "Unit tests (node 24)", "Build web client", "Swift tests", "Lint", "Prettier", "Import cycles"]
        .enumerated().map { ciRow($0 + 10, $1, "success", started, 40 + Double($0 * 23)) }
    case .failure:
      (status, workflow, title) = ("failure", "CI", "fix(terminal): keep the pty at 80x24 until the first resize")
      attempt = 2
      rows = [
        ciRow(20, "Unit tests (node 24)", "failure", started, 212, step: ("pnpm test", 4, 6)),
        ciRow(21, "Typecheck", "success", started, 96),
        ciRow(22, "Build web client", "success", started, 204),
        ciRow(23, "Swift tests", "success", started, 188),
        ciRow(24, "Lint", "success", started, 51),
        ciRow(25, "Prettier", "success", started, 22),
        ciRow(26, "Import cycles", "success", started, 31),
      ]
    default:
      (status, workflow, title) = ("cancelled", "Release", "Release v0.72.1")
      rows = [
        ciRow(30, "Build Mac app", "in_progress", started, nil, step: ("xcodebuild archive", 5, 9)),
        ciRow(31, "Notarize", "queued", nil, nil),
        ciRow(32, "Version", "success", started, 14),
      ]
    }
    let created = started.addingTimeInterval(-25)
    let finished = status == "in_progress" || status == "queued" ? Date() : started.addingTimeInterval(238)
    let run: [String: Any] = [
      "id": state.rawValue, "number": 1482 + state.rawValue % 10, "attempt": attempt, "title": title,
      "workflowId": 1, "workflowName": workflow, "workflowPath": ".github/workflows/\(workflow.lowercased()).yml",
      "event": state == .cancelled ? "workflow_dispatch" : state == .failure ? "push" : "pull_request",
      "branch": state == .failure || state == .cancelled ? "main" : GalleryGit.branch, "headSha": "4c1e9a0b2d7f",
      "status": status, "actor": "maya-chen", "createdAt": iso(status == "queued" ? Date().addingTimeInterval(-130) : created),
      "updatedAt": iso(finished), "startedAt": status == "queued" ? NSNull() : iso(started),
      "url": "https://github.com/acme/luma/actions/runs/\(state.rawValue)",
    ]
    return base.merging(["run": run, "rows": rows, "unavailable": NSNull()]) { $1 }
  }

  /// #482's checks: one failing, two running, one queued, a deploy preview from outside Actions, and two passed.
  private static var ciChecksCard: [String: Any] {
    let started = Date().addingTimeInterval(-3 * 60)
    var preview = ciRow(46, "Vercel – luma-web", "in_progress", started, nil)
    preview["runId"] = NSNull()
    preview["jobId"] = NSNull()
    preview["description"] = "Building preview deployment"
    preview["url"] = "https://vercel.com/acme/luma-web"
    return [
      "repo": "acme/luma", "number": PullRequestScenario.draftConflicts.number, "headSha": "4c1e9a0b2d7f",
      "sessionId": transcriptSession, "unavailable": NSNull(),
      "rows": [
        ciRow(40, "CI / Unit tests (node 24)", "failure", started, 151, step: ("pnpm test", 4, 6)),
        ciRow(41, "CI / Build web client", "in_progress", started, nil, step: ("pnpm build", 4, 5)),
        preview,
        ciRow(42, "E2E / Playwright", "queued", nil, nil),
        ciRow(43, "CI / Typecheck", "success", started, 96),
        ciRow(44, "CI / Lint", "success", started, 51),
      ],
    ]
  }

  private static func ciRow(
    _ id: Int, _ name: String, _ status: String, _ started: Date?, _ seconds: Double?,
    step: (String, Int, Int)? = nil
  ) -> [String: Any] {
    [
      "id": "job-\(id)", "name": name, "status": status, "startedAt": started.map(iso) ?? NSNull(),
      "completedAt": seconds.flatMap { s in started.map { iso($0.addingTimeInterval(s)) } } ?? NSNull(),
      "step": step.map { ["name": $0.0, "number": $0.1, "count": $0.2] as [String: Any] } ?? NSNull(),
      "runId": CiCardState.inProgress.rawValue, "jobId": 25_330_500_000 + id,
      "url": "https://github.com/acme/luma/actions/runs/1/job/\(id)", "description": NSNull(),
    ]
  }

  private static func iso(_ date: Date) -> String { date.formatted(.iso8601) }
}
