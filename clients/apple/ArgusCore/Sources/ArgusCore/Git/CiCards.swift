import ArgusKit
import Foundation

/// What a chat card shows of a GitHub Actions run or a pull request's checks: the host's rows, capped,
/// counted and labelled. The rows come sorted (failed, running, queued, finished).
public enum CiCards {
  /// Job rows before "N more jobs".
  public static let rowCap = 5
  /// How often an active card reads again.
  public static let refreshInterval: Duration = .seconds(10)
  /// The longest a failing or rate-limited card waits between reads.
  public static let maxBackoff: Duration = .seconds(80)

  /// Still going on GitHub, so worth reading again.
  public static func isActive(_ card: ArgusProtocol.CiRunCard) -> Bool {
    card.run?.status.isActive == true
  }

  public static func isActive(_ card: ArgusProtocol.CiChecksCard) -> Bool {
    card.rows.contains { $0.status.isActive }
  }

  /// Checks worth listing in a pull request card: some pending or failing. All passing shows only "Checks passed".
  public static func needsRows(_ rows: [ArgusProtocol.CiCardRow]) -> Bool {
    rows.contains { $0.status.isActive || $0.status == .failure || $0.status == .cancelled }
  }

  /// A cancelled run's jobs that never finished show as cancelled too.
  public static func rows(of card: ArgusProtocol.CiRunCard) -> [ArgusProtocol.CiCardRow] {
    guard card.run?.status == .cancelled else { return card.rows }
    return card.rows.map { row in
      var row = row
      if row.status.isActive { row.status = .cancelled }
      return row
    }
  }

  /// The rows on show and how many wait behind "N more jobs".
  public static func shown(_ rows: [ArgusProtocol.CiCardRow], expanded: Bool) -> (
    rows: [ArgusProtocol.CiCardRow], hidden: Int
  ) {
    guard !expanded, rows.count > rowCap else { return (rows, 0) }
    return (Array(rows.prefix(rowCap)), rows.count - rowCap)
  }

  public static func moreLabel(_ hidden: Int, noun: String = "job") -> String {
    "\(hidden) more \(noun)\(hidden == 1 ? "" : "s")"
  }

  /// "3 of 7 jobs done".
  public static func progressLabel(_ rows: [ArgusProtocol.CiCardRow], noun: String = "job") -> String {
    let done = rows.filter { !$0.status.isActive }.count
    return "\(done) of \(rows.count) \(noun)\(rows.count == 1 ? "" : "s") done"
  }

  /// One segment per job, so the bar fills from the leading edge: finished, then running, then queued.
  public static func segments(_ rows: [ArgusProtocol.CiCardRow]) -> [ArgusProtocol.CiStatus] {
    let finished = rows.filter { !$0.status.isActive }.map(\.status)
    return finished + rows.filter { $0.status == .inProgress }.map(\.status)
      + rows.filter { $0.status == .queued }.map(\.status)
  }

  /// A finished run whose jobs fold into one line that expands them: success, skipped or neutral.
  public static func folds(_ run: ArgusProtocol.CiRun) -> Bool {
    run.status == .success || run.status == .skipped || run.status == .neutral
  }

  /// "7 jobs passed".
  public static func foldedLabel(_ rows: [ArgusProtocol.CiCardRow], status: ArgusProtocol.CiStatus) -> String {
    let jobs = "\(rows.count) job\(rows.count == 1 ? "" : "s")"
    switch status {
    case .success: return "\(jobs) passed"
    case .skipped: return "\(jobs) skipped"
    default: return "\(jobs) finished"
    }
  }

  /// The header's trailing time: "Queued 2m" while it waits, the running time, or the total once done.
  public static func elapsed(_ run: ArgusProtocol.CiRun, now: Date) -> String? {
    if run.status == .queued {
      guard let created = CiDates.parse(run.createdAt) else { return "Queued" }
      return "Queued \(short(max(0, now.timeIntervalSince(created))))"
    }
    return run.duration(now: now).map(CiDates.duration)
  }

  /// A job's time so far, or its total; nil until it starts.
  public static func duration(_ row: ArgusProtocol.CiCardRow, now: Date) -> String? {
    guard let started = CiDates.parse(row.startedAt) else { return nil }
    let end = row.status.isActive ? now : (CiDates.parse(row.completedAt) ?? now)
    return CiDates.duration(max(0, end.timeIntervalSince(started)))
  }

  /// "Build · step 4 of 9" for a running job's current step or a failed one's failing step.
  public static func stepLabel(_ row: ArgusProtocol.CiCardRow) -> String? {
    guard let step = row.step, row.status == .inProgress || row.status == .failure else { return nil }
    return "\(step.name) · step \(Int(step.number)) of \(Int(step.count))"
  }

  /// "main · push", with a rerun's "attempt 2".
  public static func subtitle(_ run: ArgusProtocol.CiRun) -> String {
    var parts = [run.branch, run.event.replacingOccurrences(of: "_", with: " ")].compactMap { $0 }
    if run.attempt > 1 { parts.append("attempt \(Int(run.attempt))") }
    return parts.joined(separator: " · ")
  }

  /// Why the card shows one compact row instead of the run.
  public static func unavailableText(_ reason: ArgusProtocol.CiCardUnavailable, checks: Bool = false) -> String {
    switch reason {
    case .noGh: checks ? "Sign in to `gh` to follow these checks" : "Sign in to `gh` to follow this run"
    default: checks ? "Can't read these checks" : "Can't read this run"
    }
  }

  /// "Updated 3m ago", once reads stop landing.
  public static func updatedLabel(_ lastRead: Date, now: Date) -> String {
    let seconds = max(0, now.timeIntervalSince(lastRead))
    return seconds < 60 ? "Updated just now" : "Updated \(short(seconds)) ago"
  }

  /// `42s`, `2m`, `1h 12m`: coarse, for a wait.
  public static func short(_ interval: TimeInterval) -> String {
    let seconds = Int(interval.rounded())
    if seconds < 60 { return "\(seconds)s" }
    if seconds < 3600 { return "\(seconds / 60)m" }
    let minutes = seconds % 3600 / 60
    return minutes == 0 ? "\(seconds / 3600)h" : "\(seconds / 3600)h \(minutes)m"
  }

  /// A scoped grant can't read Actions: the link stays a pill, with no card and no retry.
  public static func hidesCard(after error: Error) -> Bool {
    if case .gateway(let payload) = error as? Transport.TransportError { return payload.isCapabilityDenied }
    return (error as? GatewayErrorPayload)?.isCapabilityDenied == true
  }

  /// Whether a card on screen reads now: not off screen, not in a backgrounded app, and not in a
  /// minimised or fully covered Mac window. `windowVisible` nil: no window to ask (the gallery's).
  public static func reads(onScreen: Bool, inBackground: Bool, windowVisible: Bool?) -> Bool {
    onScreen && !inBackground && windowVisible != false
  }

  /// The run, or one of its jobs, on GitHub.
  public static func githubURL(repo: String, runId: Int, jobId: Int? = nil) -> URL? {
    URL(string: "https://github.com/\(repo)/actions/runs/\(runId)" + (jobId.map { "/job/\($0)" } ?? ""))
  }
}

/// What a run card, a job row or a check row opens.
public struct CiRunTarget: Hashable, Sendable {
  /// The session whose Actions route opens the run; nil opens it on GitHub.
  public var sessionId: String?
  public var repo: String?
  /// Nil for a check from outside GitHub Actions, which only has its details page.
  public var runId: Int?
  public var jobId: Int?
  /// The job or check on GitHub, when the host sent one.
  public var url: String?

  public init(sessionId: String?, repo: String?, runId: Int?, jobId: Int? = nil, url: String? = nil) {
    self.sessionId = sessionId
    self.repo = repo
    self.runId = runId
    self.jobId = jobId
    self.url = url
  }

  public enum Destination: Hashable, Sendable {
    case route(ArgusRoute)
    case web(URL)
  }

  public var destination: Destination? {
    guard let runId else { return url.flatMap(URL.init(string:)).map(Destination.web) }
    if let sessionId { return .route(.sessionGit(id: sessionId, view: .actions(run: runId, job: jobId))) }
    if let repo, let url = CiCards.githubURL(repo: repo, runId: runId, jobId: jobId) { return .web(url) }
    return url.flatMap(URL.init(string:)).map(Destination.web)
  }
}
