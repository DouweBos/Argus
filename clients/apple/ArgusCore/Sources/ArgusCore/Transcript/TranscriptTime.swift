import Foundation

/// When each transcript message was sent: which messages start a calendar day
/// (a day divider) and which start a run (a header line on the desktop).
/// See spec/composites/transcript-time.md.
public enum TranscriptTime {
  /// Messages from one sender closer together than this read as one run.
  public static let runGap: Double = 5 * 60_000

  /// What a transcript row is to the timeline.
  public enum Item: Equatable, Sendable {
    /// A message with something to read, from `sender` (see `senderKey`).
    case message(id: String, sender: String, timestamp: Double?)
    /// A divider row (handoff, duty run, wake), or a teammate's thread or Slack post,
    /// which draws its own author and time: can start a day, never a run.
    case marker(id: String, timestamp: Double?)
    /// Tool activity and work logs: no part in days or runs.
    case activity
  }

  /// A calendar day in the user's time zone.
  public struct Day: Hashable, Comparable, Sendable {
    public var year: Int
    public var month: Int
    public var day: Int

    public init(year: Int, month: Int, day: Int) {
      self.year = year
      self.month = month
      self.day = day
    }

    public init(_ date: Date, calendar: Calendar = .autoupdatingCurrent) {
      let parts = calendar.dateComponents([.year, .month, .day], from: date)
      self.init(year: parts.year ?? 0, month: parts.month ?? 0, day: parts.day ?? 0)
    }

    public static func < (a: Day, b: Day) -> Bool {
      (a.year, a.month, a.day) < (b.year, b.month, b.day)
    }

    func date(_ calendar: Calendar) -> Date {
      calendar.date(from: DateComponents(year: year, month: month, day: day)) ?? .distantPast
    }
  }

  /// What a message or marker shows besides itself.
  public struct Mark: Equatable, Sendable {
    /// Set on the first message of a day: the divider above it.
    public var day: Day?
    /// The first message of a run: the desktop draws its sender and time above it.
    public var header: Bool

    public init(day: Day? = nil, header: Bool = false) {
      self.day = day
      self.header = header
    }
  }

  /// Marks for every message and marker, by id. Activity gets none.
  public static func marks(_ items: [Item], calendar: Calendar = .autoupdatingCurrent) -> [String: Mark] {
    var marks: [String: Mark] = [:]
    var day: Day?
    var sender: String?
    var last: Double = 0
    for item in items {
      switch item {
      case .activity:
        continue
      case .marker(let id, let timestamp):
        var mark = Mark()
        if let timestamp {
          let today = Day(date(timestamp), calendar: calendar)
          if today != day {
            mark.day = today
            day = today
            sender = nil
          }
        }
        marks[id] = mark
      case .message(let id, let from, let timestamp):
        // Undated: joins the run before it and never starts a day.
        guard let timestamp else {
          marks[id] = Mark()
          continue
        }
        var mark = Mark()
        let today = Day(date(timestamp), calendar: calendar)
        if today != day {
          mark.day = today
          day = today
          sender = nil
        }
        mark.header = sender != from || timestamp - last >= runGap
        sender = from
        last = timestamp
        marks[id] = mark
      }
    }
    return marks
  }

  /// A message's part in the timeline.
  public static func item(_ message: RemoteMessage) -> Item {
    if message.handoff != nil || message.dutyRun != nil || message.wake != nil || message.change != nil
      || message.note != nil || message.threadAnchor != nil || message.slackPost != nil || message.role == .system
    {
      return .marker(id: message.id, timestamp: message.timestamp)
    }
    if message.displayBlocks.isEmpty, (message.images ?? []).isEmpty,
      message.command == nil
    {
      return .activity
    }
    return .message(id: message.id, sender: senderKey(message), timestamp: message.timestamp)
  }

  /// The user, each named author, and the agent are separate senders.
  public static func senderKey(_ message: RemoteMessage) -> String {
    message.role == .user ? "user:\(message.author ?? "")" : "agent"
  }

  /// Who a header names: you, the person a message came from, or the agent.
  public static func senderName(_ message: RemoteMessage, agent: String) -> String {
    message.role == .user ? (message.author ?? "You") : agent
  }

  /// Someone besides the engineer and the agent wrote here: only then do header lines name senders.
  public static func hasThirdParty(_ messages: some Sequence<RemoteMessage>) -> Bool {
    messages.contains { message in
      let author = message.author ?? ""
      return (message.role == .user && !author.isEmpty && !argusAuthors.contains(author)) || isAgentSent(message)
    }
  }

  /// Argus sending a prompt for the engineer (a blueprint, an automation); its badge says so, and it isn't someone else.
  static let argusAuthors: Set<String> = ["Argus", "Automation", "Blueprint", "Triage"]

  /// Another agent's send_agent_message; it names its sender on its own badge.
  static func isAgentSent(_ message: RemoteMessage) -> Bool {
    guard let source = message.source, source.tool == "send_agent_message" else { return false }
    return !(source.parentAgentId ?? "").isEmpty || !(source.parentLabel ?? "").isEmpty
  }

  // MARK: Labels

  /// "Today", "Yesterday", "Saturday, December 5", or with the year for an earlier year.
  public static func label(
    _ day: Day, now: Date = .now, calendar: Calendar = .autoupdatingCurrent, locale: Locale = .autoupdatingCurrent
  ) -> String {
    let today = Day(now, calendar: calendar)
    if day == today { return "Today" }
    let yesterday = calendar.date(byAdding: .day, value: -1, to: today.date(calendar)).map { Day($0, calendar: calendar) }
    if day == yesterday { return "Yesterday" }
    var style = Date.FormatStyle(locale: locale, calendar: calendar, timeZone: calendar.timeZone)
      .weekday(.wide).month(.wide).day()
    if day.year != today.year { style = style.year() }
    return day.date(calendar).formatted(style)
  }

  /// A message's time: "10:44 PM", or "22:44" on a 24-hour clock.
  public static func time(
    _ timestamp: Double, calendar: Calendar = .autoupdatingCurrent, locale: Locale = .autoupdatingCurrent
  ) -> String {
    date(timestamp).formatted(
      Date.FormatStyle(date: .omitted, time: .shortened, locale: locale, calendar: calendar, timeZone: calendar.timeZone))
  }

  /// A time's tooltip: the full date and time.
  public static func fullTime(
    _ timestamp: Double, calendar: Calendar = .autoupdatingCurrent, locale: Locale = .autoupdatingCurrent
  ) -> String {
    date(timestamp).formatted(
      Date.FormatStyle(date: .complete, time: .shortened, locale: locale, calendar: calendar, timeZone: calendar.timeZone))
  }

  /// When "Today" next turns into "Yesterday".
  public static func nextMidnight(after now: Date, calendar: Calendar = .autoupdatingCurrent) -> Date {
    calendar.nextDate(after: now, matching: DateComponents(hour: 0, minute: 0), matchingPolicy: .nextTime)
      ?? now.addingTimeInterval(86_400)
  }

  /// The pinned day label, from where each day's divider last stood relative to
  /// the transcript's top: the latest day whose divider is above the top, pushed
  /// up by the next day's divider once it comes within `height` of the top.
  public static func sticky(tops: [Day: CGFloat], height: CGFloat) -> (day: Day, offset: CGFloat)? {
    // Latest by day, not position: a divider scrolled far off stops reporting where it is.
    guard let current = tops.filter({ $0.value < 0 }).keys.max() else { return nil }
    let next = tops.filter { $0.key > current && $0.value >= 0 }.min { $0.key < $1.key }?.value
    return (current, next.map { min(0, $0 - height) } ?? 0)
  }

  /// Epoch milliseconds, as messages carry them.
  public static func date(_ timestamp: Double) -> Date {
    Date(timeIntervalSince1970: timestamp / 1000)
  }
}
