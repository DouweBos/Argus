import ArgusKit
import Foundation

/// The signal trigger's event picker: project events first, then the ones that
/// only fire from Following, by source.
public enum SignalEventPicker {
  /// The project events, plus any kind a newer computer set that this build can't name.
  public static func options(picked: [RemoteSignalEvent]) -> [RemoteSignalEvent] {
    let shown = RemoteSignalEvent.all + RemoteSignalEvent.followEvents
    return RemoteSignalEvent.all + picked.filter { !shown.contains($0) }
  }

  /// `on` with one event switched; every other kind stays, shown or not.
  public static func toggled(_ on: [RemoteSignalEvent], _ event: RemoteSignalEvent, isOn: Bool)
    -> [RemoteSignalEvent]
  {
    var next = on.filter { $0 != event }
    if isOn { next.append(event) }
    return next
  }

  /// The SF Symbol for where a follow-only event or followed item comes from.
  public static func sourceSymbol(_ source: String) -> String {
    switch source {
    case "Slack": "number"
    case "GitHub": "arrow.triangle.pull"
    default: "checklist"
    }
  }
}

extension RemoteAutomationSignal {
  /// Switching to a daily run starts at 09:00 unless a time is already set.
  public mutating func setFire(_ fire: RemoteSignalFire) {
    self.fire = fire
    if fire == .daily, !DailyTime.isValid(dailyAt) { dailyAt = Self.defaultDailyAt }
  }
}

/// A daily run's local `HH:mm`, and the instant a time picker edits for it.
public enum DailyTime {
  public static func isValid(_ value: String?) -> Bool {
    guard let value, let (hour, minute) = parts(value) else { return false }
    return (0..<24).contains(hour) && (0..<60).contains(minute)
  }

  /// Today at `value` in `timezone`, for a picker that only shows the time.
  public static func date(_ value: String?, timezone: String?) -> Date {
    let (hour, minute) = value.flatMap(parts) ?? (9, 0)
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = zone(timezone)
    return calendar.date(bySettingHour: hour, minute: minute, second: 0, of: Date()) ?? Date()
  }

  public static func string(_ date: Date, timezone: String?) -> String {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = zone(timezone)
    let c = calendar.dateComponents([.hour, .minute], from: date)
    return String(format: "%02d:%02d", c.hour ?? 9, c.minute ?? 0)
  }

  public static func zone(_ identifier: String?) -> TimeZone {
    identifier.flatMap(TimeZone.init(identifier:)) ?? .current
  }

  private static func parts(_ value: String) -> (Int, Int)? {
    let bits = value.split(separator: ":")
    guard bits.count == 2, bits[0].count == 2, bits[1].count == 2, let h = Int(bits[0]), let m = Int(bits[1])
    else { return nil }
    return (h, m)
  }
}

/// One row of the Following section.
public struct SignalFollowRow: Identifiable, Equatable, Sendable {
  public let follow: RemoteSignalFollow
  /// Derived from the row above it (a PR's linked issue or its project): indented.
  public let derived: Bool
  public let subtitle: String
  /// Ends today or tomorrow: the subtitle says so and Extend leads the menu.
  public let endingSoon: Bool
  public let ended: Bool
  public var id: String { follow.id }
}

/// What the Following section shows: Active and Ended, each derived item
/// under the one it came from, and the words on each row.
public enum SignalFollowList {
  public struct Groups: Equatable, Sendable {
    public let active: [SignalFollowRow]
    public let ended: [SignalFollowRow]
    public var isEmpty: Bool { active.isEmpty && ended.isEmpty }
  }

  public static func groups(_ follows: [RemoteSignalFollow], now: Date = Date(), calendar: Calendar = .current)
    -> Groups
  {
    let ended = follows.filter { isEnded($0, now: now) }
    let active = follows.filter { !isEnded($0, now: now) }
    return Groups(active: tree(active, now: now, calendar: calendar), ended: tree(ended, now: now, calendar: calendar))
  }

  public static func isEnded(_ follow: RemoteSignalFollow, now: Date = Date()) -> Bool {
    follow.endedAt != nil || follow.endsAt.map { $0 <= ms(now) } == true
  }

  public static func isEndingSoon(_ follow: RemoteSignalFollow, now: Date = Date(), calendar: Calendar = .current)
    -> Bool
  {
    guard !isEnded(follow, now: now), let end = follow.endsAt else { return false }
    return daysAway(end, now: now, calendar: calendar) <= 1
  }

  /// "until 29 Dec", "ends tomorrow", "ends today", "no end", or "ended 3 Dec".
  public static func endLabel(_ follow: RemoteSignalFollow, now: Date = Date(), calendar: Calendar = .current)
    -> String
  {
    if isEnded(follow, now: now) {
      return "ended \(day(follow.endedAt ?? follow.endsAt ?? ms(now), now: now, calendar: calendar))"
    }
    guard let end = follow.endsAt else { return "no end" }
    switch daysAway(end, now: now, calendar: calendar) {
    case ...0: return "ends today"
    case 1: return "ends tomorrow"
    default: return "until \(day(end, now: now, calendar: calendar))"
    }
  }

  /// "via #1234" for a derived item, else the reason; a PR's feature terms; when it ends.
  public static func subtitle(
    _ follow: RemoteSignalFollow, derived: Bool, now: Date = Date(), calendar: Calendar = .current
  ) -> String {
    let reason = follow.reason.trimmingCharacters(in: .whitespacesAndNewlines)
    let lead = derived ? follow.via.map { "via \($0)" } : (reason.isEmpty ? nil : reason)
    let terms = follow.kind == .pullRequest && !follow.featureTerms.isEmpty
      ? follow.featureTerms.joined(separator: ", ") : nil
    return [lead, terms, endLabel(follow, now: now, calendar: calendar)].compactMap(\.self).joined(separator: " · ")
  }

  public struct Extension: Identifiable, Equatable, Sendable {
    public let label: String
    /// Milliseconds since 1970; nil is no end.
    public let endsAt: Double?
    public var id: String { label }
  }

  /// 1 week, 2 weeks, 1 month and No end, counted from the current end, or
  /// from now once that has passed.
  public static func extensions(
    _ follow: RemoteSignalFollow, now: Date = Date(), calendar: Calendar = .current
  ) -> [Extension] {
    let current = follow.endedAt == nil ? follow.endsAt.map { Date(timeIntervalSince1970: $0 / 1000) } : nil
    let from = max(current ?? now, now)
    func add(_ component: Calendar.Component, _ value: Int) -> Double {
      ms(calendar.date(byAdding: component, value: value, to: from) ?? from)
    }
    return [
      Extension(label: "1 week", endsAt: add(.day, 7)),
      Extension(label: "2 weeks", endsAt: add(.day, 14)),
      Extension(label: "1 month", endsAt: add(.month, 1)),
      Extension(label: "No end", endsAt: nil),
    ]
  }

  /// What an empty section says; a teammate's duty names whom to send links to.
  public static func emptyMessage(handle: String?) -> String {
    guard let handle = handle?.trimmingCharacters(in: CharacterSet(charactersIn: "@ ")), !handle.isEmpty else {
      return "Add a Slack thread, a channel, a pull request, or a Linear issue or project to follow."
    }
    return "Send @\(handle) a Slack thread, a channel or a pull request to follow."
  }

  /// Catch up looks back on an item still followed, and starts a run, so it needs control.
  public static func offersCatchUp(_ row: SignalFollowRow, control: Bool) -> Bool {
    control && !row.ended
  }

  public static let addPlaceholder = "Paste a Slack, GitHub or Linear link"

  /// Where Open lands in the app; nil opens the link in the browser.
  public static func route(for follow: RemoteSignalFollow) -> ArgusRoute? {
    switch follow.kind {
    case .pullRequest:
      guard let repo = follow.ref.repo, let number = follow.ref.number else { return nil }
      return .pullRequest(repo: repo, number: number)
    case .linearIssue:
      return follow.ref.identifier.map { .issues(issue: $0) }
    default:
      return nil
    }
  }

  /// The section title for a kind's source, as the event picker groups them.
  public static func source(of kind: RemoteSignalFollow.Kind) -> String {
    switch kind {
    case .slackThread, .slackChannel: "Slack"
    case .pullRequest: "GitHub"
    default: "Linear"
    }
  }

  /// Newest first, each derived item right under the one it came from, oldest first.
  private static func tree(_ follows: [RemoteSignalFollow], now: Date, calendar: Calendar) -> [SignalFollowRow] {
    let ids = Set(follows.map(\.id))
    let isChild = { (f: RemoteSignalFollow) in f.parentId.map(ids.contains) == true }
    let parents = follows.filter { !isChild($0) }.sorted { $0.addedAt > $1.addedAt }
    return parents.flatMap { parent in
      [row(parent, derived: false, now: now, calendar: calendar)]
        + follows.filter { $0.parentId == parent.id }.sorted { $0.addedAt < $1.addedAt }
        .map { row($0, derived: true, now: now, calendar: calendar) }
    }
  }

  private static func row(_ follow: RemoteSignalFollow, derived: Bool, now: Date, calendar: Calendar)
    -> SignalFollowRow
  {
    SignalFollowRow(
      follow: follow, derived: derived, subtitle: subtitle(follow, derived: derived, now: now, calendar: calendar),
      endingSoon: isEndingSoon(follow, now: now, calendar: calendar), ended: isEnded(follow, now: now))
  }

  private static func ms(_ date: Date) -> Double { date.timeIntervalSince1970 * 1000 }

  private static func daysAway(_ end: Double, now: Date, calendar: Calendar) -> Int {
    let from = calendar.startOfDay(for: now)
    let to = calendar.startOfDay(for: Date(timeIntervalSince1970: end / 1000))
    return calendar.dateComponents([.day], from: from, to: to).day ?? 0
  }

  /// "29 Dec", with the year when it isn't this one.
  private static func day(_ value: Double, now: Date, calendar: Calendar) -> String {
    let date = Date(timeIntervalSince1970: value / 1000)
    let formatter = DateFormatter()
    formatter.locale = Locale(identifier: "en_GB")
    formatter.timeZone = calendar.timeZone
    let sameYear = calendar.component(.year, from: date) == calendar.component(.year, from: now)
    formatter.dateFormat = sameYear ? "d MMM" : "d MMM yyyy"
    return formatter.string(from: date)
  }
}

extension RemoteAutomationDetail {
  /// The editor's draft after a follow change: the computer's follow list, and
  /// any event the change turned on. Unsaved edits stay; with none, it's `fresh`.
  public func withFollows(from fresh: RemoteAutomationDetail, saved: RemoteAutomationDetail?) -> RemoteAutomationDetail {
    if let saved, self == saved { return fresh }
    var next = self
    next.follows = fresh.follows
    if var signal = next.signal, let freshOn = fresh.signal?.on {
      let before = saved?.signal?.on ?? []
      signal.on += freshOn.filter { !before.contains($0) && !signal.on.contains($0) }
      next.signal = signal
    }
    return next
  }
}
