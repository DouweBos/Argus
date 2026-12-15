import ArgusKit
import Foundation

/// The Overview's status line: one state, its words, and its one trailing action.
public struct AutomationStatusLine: Hashable, Sendable {
  public enum State: Hashable, Sendable {
    case running(runId: String, since: Double)
    case scheduled(next: Double)
    case onTrigger
    case paused
    case failed(runId: String)
  }

  public enum Action: Hashable, Sendable {
    /// Open the running run.
    case open(runId: String)
    case turnOn
    case openRun(runId: String)
  }

  public let state: State
  public let text: String
  public let action: Action?
  public var isWarning: Bool { if case .failed = state { true } else { false } }

  /// Running beats paused, paused beats a failed last run, and only then the next time.
  public init(automation: RemoteAutomation, detail: RemoteAutomationDetail?, runs: [RemoteAutomationRun], now: Date = Date()) {
    let newestFirst = runs.sorted { $0.startedAt > $1.startedAt }
    if let running = newestFirst.first(where: \.isActive) {
      state = .running(runId: running.id, since: running.startedAt)
      text = "Running now · \(Self.elapsed(since: running.startedAt, now: now))"
      action = .open(runId: running.id)
    } else if !automation.enabled {
      state = .paused
      text = "Paused"
      action = .turnOn
    } else if let last = newestFirst.first(where: { $0.status != .skipped }), last.status == .failed {
      state = .failed(runId: last.id)
      let reason = last.error.flatMap(RunOutcome.firstLine) ?? "no reason given"
      text = "Last run failed: \(reason)"
      action = .openRun(runId: last.id)
    } else if let next = automation.nextRunAt {
      state = .scheduled(next: next)
      text = "Next run \(Self.when(next, now: now))"
      action = nil
    } else {
      state = .onTrigger
      text = detail.map(AutomationSentence.runsWhen) ?? "Runs on its trigger"
      action = nil
    }
  }

  /// "3m", "1h 4m": how long a run has been going.
  public static func elapsed(since startedAt: Double, now: Date = Date()) -> String {
    let minutes = max(0, Int((now.timeIntervalSince1970 * 1000 - startedAt) / 60_000))
    if minutes < 1 { return "just started" }
    if minutes < 60 { return "\(minutes)m" }
    return "\(minutes / 60)h \(minutes % 60)m"
  }

  /// "today at 9:00", "tomorrow at 9:00", "Thu at 9:00", "Jan 5 at 9:00".
  public static func when(_ epochMs: Double, now: Date = Date(), calendar: Calendar = .current) -> String {
    let date = Date(timeIntervalSince1970: epochMs / 1000)
    let time = date.formatted(date: .omitted, time: .shortened)
    if calendar.isDate(date, inSameDayAs: now) { return "today at \(time)" }
    if let tomorrow = calendar.date(byAdding: .day, value: 1, to: now), calendar.isDate(date, inSameDayAs: tomorrow) {
      return "tomorrow at \(time)"
    }
    if let week = calendar.date(byAdding: .day, value: 6, to: now), date < week {
      return "\(date.formatted(.dateTime.weekday(.abbreviated))) at \(time)"
    }
    return "\(date.formatted(.dateTime.month(.abbreviated).day())) at \(time)"
  }
}

/// What a run came to, in the run row's words.
public enum RunOutcome {
  /// "3 proposals", "Skipped: no new issues", "Failed: the precheck exited with code 1".
  public static func text(_ run: RemoteAutomationRun) -> String {
    switch run.status {
    case .queued: return "Waiting to start"
    case .running: return "Running"
    case .cancelled: return "Cancelled"
    case .skipped: return "Skipped: " + (run.error.flatMap(firstLine).map(withoutSkippedPrefix) ?? "nothing to do")
    case .failed: return "Failed: " + (run.error.flatMap(firstLine) ?? "no reason given")
    case .succeeded: return run.reportPreview.flatMap(firstLine) ?? "Finished without a report"
    }
  }

  static func firstLine(_ text: String) -> String? {
    text.split(whereSeparator: \.isNewline).map { $0.trimmingCharacters(in: .whitespaces) }.first { !$0.isEmpty }
  }

  /// The precheck's reasons start "Skipped — …"; the row says Skipped already.
  private static func withoutSkippedPrefix(_ line: String) -> String {
    for prefix in ["Skipped — ", "Skipped - ", "Skipped: "] where line.hasPrefix(prefix) {
      let rest = line.dropFirst(prefix.count)
      return rest.prefix(1).lowercased() + rest.dropFirst()
    }
    return line
  }
}

/// The Overview's run strip: the last thirty runs, oldest first, and the line under them.
public struct RunStrip: Hashable, Sendable {
  public struct Bar: Hashable, Sendable, Identifiable {
    public let id: String
    public let status: RemoteAutomationRunStatus
    /// 0...1 of the longest run in the strip; a running run counts up to now.
    public let height: Double
  }

  public static let limit = 30

  public let bars: [Bar]
  /// "26 succeeded · 2 failed · 2 skipped · $12.40".
  public let summary: String

  public init(runs: [RemoteAutomationRun], now: Date = Date()) {
    let shown = Array(runs.sorted { $0.startedAt > $1.startedAt }.prefix(Self.limit).reversed())
    let nowMs = now.timeIntervalSince1970 * 1000
    let durations = shown.map { max(0, ($0.finishedAt ?? nowMs) - $0.startedAt) }
    let longest = durations.max() ?? 0
    bars = zip(shown, durations).map { run, duration in
      Bar(id: run.id, status: run.status, height: longest > 0 ? max(0.15, duration / longest) : 0.15)
    }
    var counts: [String] = []
    for (status, word) in [
      (RemoteAutomationRunStatus.succeeded, "succeeded"), (.failed, "failed"), (.skipped, "skipped"),
      (.cancelled, "cancelled"), (.running, "running"),
    ] {
      let count = shown.filter { $0.status == status || (status == .running && $0.status == .queued) }.count
      if count > 0 { counts.append("\(count) \(word)") }
    }
    let cost = shown.compactMap(\.costUsd).reduce(0, +)
    if cost > 0 { counts.append(String(format: "$%.2f", cost)) }
    summary = counts.joined(separator: " · ")
  }
}

/// Proposed → Kept → Merged, from the calibration the host keeps.
public struct TrackRecordFunnel: Hashable, Sendable {
  public struct Dismissal: Hashable, Sendable {
    public let title: String
    public let reason: String
  }

  public let proposed: Int
  public let kept: Int
  public let merged: Int
  /// Newest first, at most three; Show All lists the rest.
  public let dismissals: [Dismissal]
  public let moreDismissals: Int

  /// Nil until it has proposed something.
  public init?(_ calibration: ArgusProtocol.AutomationCalibration?) {
    guard let calibration, calibration.sample > 0 else { return nil }
    proposed = Int(calibration.sample)
    kept = Int(calibration.accepted + calibration.autoStarted + calibration.resolved)
    merged = Int(calibration.merged)
    dismissals = calibration.dismissals.prefix(3).map { Dismissal(title: $0.title, reason: $0.reason) }
    moreDismissals = max(0, calibration.dismissals.count - 3)
  }
}
