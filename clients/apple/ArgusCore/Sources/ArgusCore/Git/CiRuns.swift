import ArgusKit
import Foundation

extension ArgusProtocol.CiStatus {
  /// Still going to change on GitHub, so worth polling.
  public var isActive: Bool { self == .queued || self == .inProgress }

  /// The statuses a run list can filter by, in the order a menu lists them.
  public static let filterable: [ArgusProtocol.CiStatus] = [.queued, .inProgress, .success, .failure, .cancelled]

  public var title: String {
    switch self {
    case .queued: "Queued"
    case .inProgress: "In progress"
    case .success: "Success"
    case .failure: "Failed"
    case .cancelled: "Cancelled"
    case .skipped: "Skipped"
    case .neutral: "Neutral"
    default: rawValue
    }
  }
}

extension ArgusProtocol.CiRun {
  public var shortSha: String { String(headSha.prefix(7)) }

  /// Running time of a finished attempt, or time so far of an active one.
  public func duration(now: Date = Date()) -> TimeInterval? {
    guard let started = CiDates.parse(startedAt) else { return nil }
    let end = status.isActive ? now : (CiDates.parse(updatedAt) ?? now)
    return max(0, end.timeIntervalSince(started))
  }
}

extension ArgusProtocol.CiJob {
  public func duration(now: Date = Date()) -> TimeInterval? {
    guard let started = CiDates.parse(startedAt) else { return nil }
    return max(0, (CiDates.parse(completedAt) ?? now).timeIntervalSince(started))
  }

  /// A job's log is only there once it has finished.
  public var hasLog: Bool { !status.isActive }
}

extension ArgusProtocol.CiStep {
  public var duration: TimeInterval? {
    guard let started = CiDates.parse(startedAt), let completed = CiDates.parse(completedAt) else { return nil }
    return max(0, completed.timeIntervalSince(started))
  }
}

/// GitHub's ISO dates, with or without fractional seconds.
public enum CiDates {
  public static func parse(_ iso: String?) -> Date? {
    guard let iso, !iso.isEmpty else { return nil }
    if let date = try? Date(iso, strategy: .iso8601) { return date }
    return try? Date(iso, strategy: Date.ISO8601FormatStyle(includingFractionalSeconds: true))
  }

  /// `42s`, `3m 07s`, `1h 12m`.
  public static func duration(_ interval: TimeInterval) -> String {
    let seconds = Int(interval.rounded())
    if seconds < 60 { return "\(seconds)s" }
    if seconds < 3600 { return "\(seconds / 60)m \(String(format: "%02d", seconds % 60))s" }
    return "\(seconds / 3600)h \(String(format: "%02d", seconds % 3600 / 60))m"
  }
}

/// A job's raw log as a person reads it.
public enum CiLog {
  /// Drops the timestamp GitHub puts before every line and its `##[endgroup]`
  /// markers, and names `##[error]`/`##[warning]` lines the way GitHub's page does.
  public static func display(_ raw: String) -> [String] {
    var lines: [String] = []
    for var line in raw.split(separator: "\n", omittingEmptySubsequences: false).map(String.init) {
      if line.hasSuffix("\r") { line.removeLast() }
      if line.first == "\u{FEFF}" { line.removeFirst() }
      line = stripTimestamp(line)
      if line.hasPrefix("##[endgroup]") { continue }
      for (marker, replacement) in markers where line.hasPrefix(marker) {
        line = replacement + line.dropFirst(marker.count)
        break
      }
      lines.append(line)
    }
    while lines.last?.isEmpty == true { lines.removeLast() }
    return lines
  }

  private static let markers = [
    ("##[group]", ""), ("##[error]", "Error: "), ("##[warning]", "Warning: "), ("##[notice]", "Notice: "),
    ("##[debug]", "Debug: "), ("##[command]", ""),
  ]

  /// `2024-05-01T10:00:00.1234567Z ` at the start of a line.
  static func stripTimestamp(_ line: String) -> String {
    guard line.count >= 20, line.first?.isNumber == true,
      let match = line.prefixMatch(of: /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z ?/)
    else { return line }
    return String(line[match.range.upperBound...])
  }
}
