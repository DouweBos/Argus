import ArgusCore
import Foundation
import Testing

@Suite("Transcript time")
struct TranscriptTimeTests {
  private let calendar: Calendar = {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = TimeZone(identifier: "Europe/Amsterdam")!
    return calendar
  }()
  private let locale = Locale(identifier: "en_US")

  /// Epoch ms of a local time in Amsterdam.
  private func at(_ year: Int, _ month: Int, _ day: Int, _ hour: Int, _ minute: Int = 0) -> Double {
    calendar.date(from: DateComponents(year: year, month: month, day: day, hour: hour, minute: minute))!
      .timeIntervalSince1970 * 1000
  }

  private func agent(_ id: String, _ time: Double?) -> TranscriptTime.Item {
    .message(id: id, sender: "agent", timestamp: time)
  }

  private func user(_ id: String, _ time: Double?) -> TranscriptTime.Item {
    .message(id: id, sender: "user:", timestamp: time)
  }

  private func marks(_ items: [TranscriptTime.Item]) -> [String: TranscriptTime.Mark] {
    TranscriptTime.marks(items, calendar: calendar)
  }

  @Test("a day divider stands before the first message of each day")
  func dividerPerDay() {
    let marks = marks([
      user("a", at(2026, 12, 5, 9)), agent("b", at(2026, 12, 5, 9, 1)),
      user("c", at(2026, 12, 6, 10)), agent("d", at(2026, 12, 6, 10, 1)),
    ])
    #expect(marks["a"]?.day == .init(year: 2026, month: 12, day: 5))
    #expect(marks["b"]?.day == nil)
    #expect(marks["c"]?.day == .init(year: 2026, month: 12, day: 6))
    #expect(marks["d"]?.day == nil)
  }

  @Test("a reply 3 minutes after the one before it continues the run")
  func continuesRun() {
    let marks = marks([agent("a", at(2026, 12, 5, 9)), agent("b", at(2026, 12, 5, 9, 3))])
    #expect(marks["a"]?.header == true)
    #expect(marks["b"]?.header == false)
  }

  @Test("a reply 5 or more minutes later starts a new run")
  func newRunAfterGap() {
    let marks = marks([agent("a", at(2026, 12, 5, 9)), agent("b", at(2026, 12, 5, 9, 5))])
    #expect(marks["b"]?.header == true)
  }

  @Test("another sender starts a run")
  func newSender() {
    let marks = marks([user("a", at(2026, 12, 5, 9)), agent("b", at(2026, 12, 5, 9, 1))])
    #expect(marks["b"]?.header == true)
  }

  @Test("an undated message joins the run before it and never starts a day")
  func undated() {
    let marks = marks([agent("a", at(2026, 12, 5, 9)), agent("b", nil), agent("c", at(2026, 12, 5, 9, 4))])
    #expect(marks["b"] == TranscriptTime.Mark())
    #expect(marks["c"]?.header == false)
  }

  @Test("activity neither starts nor ends a run")
  func activity() {
    let marks = marks([agent("a", at(2026, 12, 5, 9)), .activity, agent("b", at(2026, 12, 5, 9, 2))])
    #expect(marks["b"]?.header == false)
    #expect(marks.count == 2)
  }

  @Test("a day divider ends a run")
  func dayEndsRun() {
    let marks = marks([agent("a", at(2026, 12, 5, 23, 59)), agent("b", at(2026, 12, 6, 0, 0))])
    #expect(marks["b"]?.day != nil)
    #expect(marks["b"]?.header == true)
  }

  @Test("a marker can start a day but never a run")
  func marker() {
    let marks = marks([
      agent("a", at(2026, 12, 5, 9)), .marker(id: "m", timestamp: at(2026, 12, 5, 9, 1)),
      agent("b", at(2026, 12, 5, 9, 2)), .marker(id: "n", timestamp: at(2026, 12, 6, 2)), agent("c", at(2026, 12, 6, 2, 1)),
    ])
    #expect(marks["m"] == TranscriptTime.Mark())
    #expect(marks["b"]?.header == false)
    #expect(marks["n"]?.day == .init(year: 2026, month: 12, day: 6))
    #expect(marks["c"]?.day == nil)
    #expect(marks["c"]?.header == true)
  }

  @Test("labels say Today, Yesterday, the date, and the year for an earlier year")
  func labels() {
    let now = TranscriptTime.date(at(2026, 12, 14, 12))
    func label(_ y: Int, _ m: Int, _ d: Int) -> String {
      TranscriptTime.label(.init(year: y, month: m, day: d), now: now, calendar: calendar, locale: locale)
    }
    #expect(label(2026, 12, 14) == "Today")
    #expect(label(2026, 12, 13) == "Yesterday")
    #expect(label(2026, 12, 5) == "Saturday, December 5")
    #expect(label(2025, 10, 22) == "Wednesday, October 22, 2025")
  }

  @Test("after midnight, Today turns into Yesterday")
  func rollover() {
    let day = TranscriptTime.Day(year: 2026, month: 12, day: 14)
    let evening = TranscriptTime.date(at(2026, 12, 14, 23, 50))
    let midnight = TranscriptTime.nextMidnight(after: evening, calendar: calendar)
    #expect(midnight == TranscriptTime.date(at(2026, 12, 15, 0)))
    #expect(TranscriptTime.label(day, now: evening, calendar: calendar, locale: locale) == "Today")
    #expect(TranscriptTime.label(day, now: midnight, calendar: calendar, locale: locale) == "Yesterday")
  }

  @Test("times follow the locale's clock")
  func times() {
    let time = at(2026, 12, 5, 22, 44)
    #expect(TranscriptTime.time(time, calendar: calendar, locale: locale) == "10:44\u{202F}PM")
    #expect(TranscriptTime.time(time, calendar: calendar, locale: Locale(identifier: "nl_NL")) == "22:44")
  }

  @Test("tool-only messages are activity, dividers are markers")
  func classify() {
    let reply = RemoteMessage(id: "a", role: .assistant, textBlocks: ["hi"], timestamp: 1)
    let tools = RemoteMessage(id: "b", role: .assistant, textBlocks: [], timestamp: 1)
    let mine = RemoteMessage(id: "c", role: .user, textBlocks: ["yo"], author: "Sam", timestamp: 1)
    #expect(TranscriptTime.item(reply) == .message(id: "a", sender: "agent", timestamp: 1))
    #expect(TranscriptTime.item(tools) == .activity)
    #expect(TranscriptTime.item(mine) == .message(id: "c", sender: "user:Sam", timestamp: 1))
    #expect(TranscriptTime.senderName(mine, agent: "Disk Janitor") == "Sam")
    #expect(TranscriptTime.senderName(reply, agent: "Disk Janitor") == "Disk Janitor")
  }

  @Test("names are hidden with only the engineer and the agent")
  func namesHidden() {
    let mine = RemoteMessage(id: "a", role: .user, textBlocks: ["yo"], timestamp: 1)
    let reply = RemoteMessage(id: "b", role: .assistant, textBlocks: ["hi"], timestamp: 2)
    let spawn = RemoteMessage(
      id: "c", role: .system, textBlocks: ["go"],
      source: RemoteMessageSource(kind: "mcp", tool: "spawn_agent", parentAgentId: "p"), timestamp: 3)
    #expect(!TranscriptTime.hasThirdParty([mine, reply, spawn]))
  }

  @Test("names show once a guest or another agent has written")
  func namesShown() {
    let reply = RemoteMessage(id: "a", role: .assistant, textBlocks: ["hi"], timestamp: 1)
    let guest = RemoteMessage(id: "b", role: .user, textBlocks: ["yo"], author: "Sam", timestamp: 2)
    let agent = RemoteMessage(
      id: "c", role: .system, textBlocks: ["go"],
      source: RemoteMessageSource(kind: "mcp", tool: "send_agent_message", parentLabel: "Fix login"), timestamp: 3)
    #expect(TranscriptTime.hasThirdParty([reply, guest]))
    #expect(TranscriptTime.hasThirdParty([reply, agent]))
  }

  @Test("Argus's own prompts, like a blueprint's, aren't someone else")
  func argusAuthorsHidden() {
    let reply = RemoteMessage(id: "a", role: .assistant, textBlocks: ["hi"], timestamp: 1)
    let blueprint = RemoteMessage(id: "b", role: .user, textBlocks: ["build"], author: "Blueprint", timestamp: 2)
    let automation = RemoteMessage(id: "c", role: .user, textBlocks: ["run"], author: "Automation", timestamp: 3)
    #expect(!TranscriptTime.hasThirdParty([blueprint, reply, automation]))
  }

  @Test("the sticky day is the latest one scrolled past, pushed up by the next divider")
  func sticky() {
    let a = TranscriptTime.Day(year: 2026, month: 12, day: 5)
    let b = TranscriptTime.Day(year: 2026, month: 12, day: 13)
    let c = TranscriptTime.Day(year: 2026, month: 12, day: 14)
    #expect(TranscriptTime.sticky(tops: [a: 20], height: 32) == nil)
    // `a` stopped reporting above `b`, which has scrolled further: `b` still wins.
    #expect(TranscriptTime.sticky(tops: [a: -40, b: -300, c: 400], height: 32)! == (b, 0))
    #expect(TranscriptTime.sticky(tops: [b: -300, c: 12], height: 32)! == (b, -20))
  }
}
