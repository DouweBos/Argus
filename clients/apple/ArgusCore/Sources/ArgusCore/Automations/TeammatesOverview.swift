import ArgusKit
import Foundation

/// What `/teammates` says about each teammate and the team as a whole, worked
/// out from the host's summaries (already ordered working first, then by last
/// activity) and the automations list, where each duty carries its teammate.
public enum TeammatesOverview {
  /// The Background automations section's rows at most; Show All has the rest.
  public static let backgroundLimit = 5

  // MARK: A card

  /// What a card says under its tagline.
  public enum LastMessage: Equatable, Sendable {
    /// Running a duty: its name, or "a duty" from a host that doesn't send it.
    case working(duty: String)
    case failed(reason: String)
    case thread(title: String, surface: ArgusProtocol.TeammateThreadSurface?, at: Double)
    /// "No conversations yet".
    case noConversations
    /// Nothing: the tagline already says what it does.
    case hidden
  }

  public static func lastMessage(_ summary: ArgusProtocol.TeammateSummary) -> LastMessage {
    if summary.working == true {
      let duty = summary.workingDuty?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
      return .working(duty: duty.isEmpty ? "a duty" : duty)
    }
    if let failure = summary.latestThread?.failure { return .failed(reason: failure.reason) }
    if let thread = summary.latestThread, !thread.title.isEmpty {
      // A conversation started in Argus has no surface worth an icon.
      let surface = thread.main == true || thread.surface == .direct ? nil : thread.surface
      return .thread(title: thread.title, surface: surface, at: thread.lastMessageAt ?? thread.lastOpenedAt)
    }
    return summary.teammate.tagline.isEmpty ? .noConversations : .hidden
  }

  /// The teammate's duties, as the automations list has them.
  public static func duties(of teammateId: String, in automations: [RemoteAutomation]) -> [RemoteAutomation] {
    automations.filter { $0.teammateId == teammateId }
  }

  /// The soonest scheduled run among its enabled duties.
  public static func nextDutyRun(of teammateId: String, in automations: [RemoteAutomation]) -> Double? {
    duties(of: teammateId, in: automations).filter(\.enabled).compactMap(\.nextRunAt).min()
  }

  /// "3 duties · next at 9:00", "3 duties · on a trigger", "3 duties · paused", "No duties".
  public static func footer(
    _ summary: ArgusProtocol.TeammateSummary, automations: [RemoteAutomation], now: Date = Date()
  ) -> String {
    let count = Int(summary.dutyCount)
    guard count > 0 else { return "No duties" }
    let duties = "\(count) dut\(count == 1 ? "y" : "ies")"
    if !summary.teammate.enabled { return "\(duties) · paused" }
    if let next = nextDutyRun(of: summary.teammate.id, in: automations) {
      return "\(duties) · next \(Labels.clockTime(next, now: now))"
    }
    return "\(duties) · on a trigger"
  }

  // MARK: The Now strip

  public enum NowPart: String, CaseIterable, Sendable {
    case working, reports, upcoming
  }

  /// What the team is up to; empty hides the strip.
  public struct Now: Equatable, Sendable {
    /// The working teammates, in the list's order.
    public var working: [String]
    public var reports: Int
    /// The soonest scheduled run of an active teammate's duty.
    public var nextDutyAt: Double?

    public var isEmpty: Bool { working.isEmpty && reports == 0 && nextDutyAt == nil }

    /// The parts with something to say, in the order they read.
    public var parts: [NowPart] {
      var parts: [NowPart] = []
      if !working.isEmpty { parts.append(.working) }
      if reports > 0 { parts.append(.reports) }
      if nextDutyAt != nil { parts.append(.upcoming) }
      return parts
    }

    public func label(_ part: NowPart, now: Date = Date()) -> String {
      switch part {
      case .working: "\(working.count) working now"
      case .reports: "\(reports) new report\(reports == 1 ? "" : "s")"
      case .upcoming: "next duty \(nextDutyAt.map { Labels.clockTime($0, now: now) } ?? "")"
      }
    }
  }

  public static func now(
    _ summaries: [ArgusProtocol.TeammateSummary], automations: [RemoteAutomation]
  ) -> Now {
    // A paused teammate's duties don't run, so they aren't next.
    let active = Set(summaries.filter(\.teammate.enabled).map(\.teammate.id))
    let next = automations
      .filter { $0.enabled && $0.teammateId.map(active.contains) == true }
      .compactMap(\.nextRunAt).min()
    return Now(
      working: summaries.filter { $0.working == true }.map(\.teammate.id),
      reports: summaries.count(where: \.hasUnreadReport),
      nextDutyAt: next)
  }

  // MARK: Background automations

  /// The automations no teammate runs, soonest next run first; the rest keep the host's order.
  public static func background(_ automations: [RemoteAutomation]) -> [RemoteAutomation] {
    let standalone = automations.filter { $0.teammateId == nil }
    let scheduled = standalone.filter { $0.enabled && $0.nextRunAt != nil }
      .sorted { ($0.nextRunAt ?? 0) < ($1.nextRunAt ?? 0) }
    let ids = Set(scheduled.map(\.id))
    return scheduled + standalone.filter { !ids.contains($0.id) }
  }
}
