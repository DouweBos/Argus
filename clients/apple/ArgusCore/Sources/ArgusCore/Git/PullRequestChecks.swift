import ArgusKit
import Foundation

/// A pull request's checks grouped as GitHub's merge box groups them (spec/composites/pull-request-detail.md),
/// as `client-core`'s `prChecks.ts`.
public enum PullRequestChecks {
  /// What was done with a pull request's checks, for telemetry.
  public enum UsedAction: String, Sendable {
    case unfold, fold
    /// An Actions check's run opened inside the pull request.
    case openRun = "open_run"
    /// A check opened in the browser: from outside Actions, or a run Argus can't show.
    case openDetails = "open_details"
  }

  /// Where on the pull request it was done.
  public enum Surface: String, Sendable {
    case mergeBox = "merge_box"
    case checksTab = "checks_tab"
  }
  public enum GroupKind: String, CaseIterable, Hashable, Sendable {
    case failing, inProgress = "in_progress", skipped, passed

    var noun: String {
      switch self {
      case .failing: "failing"
      case .inProgress: "in progress"
      case .skipped: "skipped"
      case .passed: "successful"
      }
    }

    /// Failing and in-progress groups start open, the rest folded.
    public var startsOpen: Bool { self == .failing || self == .inProgress }
  }

  public struct Group: Identifiable, Sendable {
    public var kind: GroupKind
    public var rows: [ArgusProtocol.CiCardRow]
    public var id: GroupKind { kind }
    /// "2 failing checks".
    public var label: String { PullRequestChecks.label(kind, count: rows.count) }
  }

  public static func group(of status: ArgusProtocol.CiStatus) -> GroupKind {
    switch status {
    case .failure, .cancelled: .failing
    case .queued, .inProgress: .inProgress
    case .skipped, .neutral: .skipped
    default: .passed
    }
  }

  public static func label(_ kind: GroupKind, count: Int) -> String {
    "\(count) \(kind.noun) check\(count == 1 ? "" : "s")"
  }

  /// The groups that have checks, failing first; the host's order holds within each.
  public static func groups(_ rows: [ArgusProtocol.CiCardRow]) -> [Group] {
    GroupKind.allCases.compactMap { kind in
      let inGroup = rows.filter { group(of: $0.status) == kind }
      return inGroup.isEmpty ? nil : Group(kind: kind, rows: inGroup)
    }
  }

  /// `Workflow / Job (event)`, or a check's own name outside Actions.
  public static func title(_ row: ArgusProtocol.CiCardRow) -> String {
    let name = row.workflow.map { "\($0) / \(row.name)" } ?? row.name
    return row.event.map { "\(name) (\($0))" } ?? name
  }

  /// Branch protection names the checks it requires.
  public static func requiredNames(_ checks: [ArgusProtocol.PullRequestCheck]) -> Set<String> {
    Set(checks.filter(\.isRequired).map(\.name))
  }

  /// "7 minutes ago", coarse as GitHub's.
  public static func ago(_ interval: TimeInterval) -> String {
    let minutes = Int(max(0, interval) / 60)
    if minutes < 1 { return "just now" }
    func unit(_ n: Int, _ word: String) -> String { "\(n) \(word)\(n == 1 ? "" : "s") ago" }
    if minutes < 60 { return unit(minutes, "minute") }
    let hours = minutes / 60
    return hours < 24 ? unit(hours, "hour") : unit(hours / 24, "day")
  }

  /// "Started 7 minutes ago", "Failing after 2m", with a check's own description after a dash.
  public static func detail(_ row: ArgusProtocol.CiCardRow, now: Date) -> String {
    let started = CiDates.parse(row.startedAt)
    let completed = CiDates.parse(row.completedAt)
    let took = started.flatMap { s in completed.map { CiCards.short(max(0, $0.timeIntervalSince(s))) } }
    func since(_ date: Date) -> String { ago(now.timeIntervalSince(date)) }
    let phrase: String =
      switch row.status {
      case .queued: "Queued"
      case .inProgress: started.map { "Started \(since($0))" } ?? "In progress"
      case .success: took.map { "Successful in \($0)" } ?? "Successful"
      case .failure: took.map { "Failing after \($0)" } ?? "Failing"
      case .cancelled: took.map { "Cancelled after \($0)" } ?? "Cancelled"
      case .skipped: completed.map { "Skipped \(since($0))" } ?? "Skipped"
      default: completed.map { "Completed \(since($0))" } ?? "Neutral"
      }
    guard let description = row.description, !description.isEmpty else { return phrase }
    return "\(phrase) — \(description)"
  }

  public enum Target: Hashable, Sendable {
    /// An Actions job: its run opens inside the pull request.
    case run(runId: Int, jobId: Int?)
    /// Any other check: its details page in the browser.
    case web(URL)
  }

  public static func target(_ row: ArgusProtocol.CiCardRow) -> Target? {
    if let run = row.runId { return .run(runId: Int(run), jobId: row.jobId.map { Int($0) }) }
    guard let raw = row.url, let url = URL(string: raw), ["http", "https"].contains(url.scheme?.lowercased())
    else { return nil }
    return .web(url)
  }

  /// The pull request's own checks as rows, until the live read lands or where it can't (GitLab).
  public static func rows(of checks: [ArgusProtocol.PullRequestCheck]) -> [ArgusProtocol.CiCardRow] {
    checks.enumerated().map { index, check in
      let job = (check.detailsUrl ?? "").firstMatch(of: /\/actions\/runs\/(\d+)\/job\/(\d+)/)
      return ArgusProtocol.CiCardRow(
        id: "pr:\(index):\(check.name)", name: check.name, status: status(of: check),
        runId: job.flatMap { Double($0.1) }, jobId: job.flatMap { Double($0.2) }, url: check.detailsUrl,
        description: check.description)
    }
  }

  static func status(of check: ArgusProtocol.PullRequestCheck) -> ArgusProtocol.CiStatus {
    switch check.conclusion {
    case .success?: .success
    case .skipped?: .skipped
    case .neutral?: .neutral
    case .cancelled?, .stale?: .cancelled
    case nil: check.status == .inProgress ? .inProgress : .queued
    default: .failure
    }
  }

  /// The phone's pull request checks in the Mac's shape, for `rows(of:)` and `requiredNames`.
  public static func checks(of remote: [RemotePullRequestCheck]) -> [ArgusProtocol.PullRequestCheck] {
    remote.map { check in
      ArgusProtocol.PullRequestCheck(
        conclusion: check.conclusion.map { ArgusProtocol.CheckConclusion(rawValue: $0.lowercased()) },
        detailsUrl: check.detailsUrl, name: check.name,
        status: check.status.map { ArgusProtocol.CheckStatus(rawValue: $0.lowercased()) }, description: nil,
        isRequired: check.required ?? false)
    }
  }

  /// The checks to list: the live read once it lands, else the pull request's own.
  public static func rows(
    live: ArgusProtocol.CiChecksCard?, fallback checks: [ArgusProtocol.PullRequestCheck]
  ) -> [ArgusProtocol.CiCardRow] {
    if let live, live.unavailable == nil, !live.rows.isEmpty || checks.isEmpty { return live.rows }
    return rows(of: checks)
  }
}
