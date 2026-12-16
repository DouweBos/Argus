import ArgusKit
import Foundation
import Testing

@testable import ArgusCore

struct TeammatesOverviewTests {
  private let now = Date(timeIntervalSince1970: 1_800_000_000)
  private var nowMs: Double { now.timeIntervalSince1970 * 1000 }

  private func decode<T: Decodable>(_ json: String) throws -> T {
    try JSONDecoder().decode(T.self, from: Data(json.utf8))
  }

  private func automation(
    _ id: String, teammate: String? = nil, enabled: Bool = true, next: Double? = nil, kind: String = "schedule"
  ) throws -> RemoteAutomation {
    var automation: RemoteAutomation = try decode(
      """
      {"id":"\(id)","name":"\(id)","description":"","enabled":\(enabled),"trigger_kind":"\(kind)",\
      "projects":[],"running":false}
      """)
    automation.teammateId = teammate
    automation.nextRunAt = next
    return automation
  }

  private func summary(
    _ id: String, enabled: Bool = true, tagline: String = "", duties: Int = 0, unread: Bool = false,
    working: Bool = false, workingDuty: String? = nil, thread: String? = nil
  ) throws -> ArgusProtocol.TeammateSummary {
    let teammate = """
      {"id":"\(id)","name":"\(id)","handle":"\(id)","tagline":"\(tagline)","color":"blue",\
      "avatar":{"kind":"initials"},"enabled":\(enabled),"scope":{"repo_roots":[]},"source_ids":[],\
      "autonomy":null,"project_autonomy":[],"guardrails":{"confidence_threshold":0.8,\
      "max_concurrent_sessions":2,"max_files_changed":25,"max_cost_usd_per_run":0,"max_run_minutes":20,\
      "path_denylist":[],"require_clean_ci":true,"retry_other_accounts":true,"push_to_existing_branches":false},\
      "runner":null,"model":null,"claude_account_id":null,"template_id":null,"seeded_soul_hash":null,\
      "created_at":0,"updated_at":0}
      """
    var json = """
      {"teammate":\(teammate),"duty_count":\(duties),"has_unread_report":\(unread),"working":\(working)
      """
    if let workingDuty { json += ",\"working_duty\":\"\(workingDuty)\"" }
    if let thread { json += ",\"latest_thread\":\(thread)" }
    return try decode(json + "}")
  }

  private func thread(
    _ title: String, surface: String = "direct", failure: String? = nil, last: String? = nil
  ) -> String {
    let failed = failure.map { ",\"failure\":{\"kind\":\"error\",\"reason\":\"\($0)\",\"at\":1}" } ?? ""
    let said = last.map { ",\"last_message\":\"\($0)\"" } ?? ""
    return """
      {"id":"t","teammate_id":"a","surface":"\(surface)","title":"\(title)","agent_id":"x","created_at":1,\
      "last_opened_at":2,"last_message_at":3,"archived":false\(failed)\(said)}
      """
  }

  @Test("a working card names its duty, falling back to a duty from an older host")
  func working() throws {
    #expect(
      TeammatesOverview.lastMessage(try summary("a", working: true, workingDuty: "Fix my red CI"))
        == .working(duty: "Fix my red CI"))
    #expect(TeammatesOverview.lastMessage(try summary("a", working: true)) == .working(duty: "a duty"))
  }

  @Test("a card's last message: failure, thread with its surface, tagline only, nothing at all")
  func lastMessage() throws {
    #expect(
      TeammatesOverview.lastMessage(try summary("a", thread: thread("Hi", failure: "Hit the usage limit.")))
        == .failed(reason: "Hit the usage limit."))
    #expect(
      TeammatesOverview.lastMessage(try summary("a", thread: thread("ENG-1 flakes", surface: "linear")))
        == .thread(title: "ENG-1 flakes", surface: .linear, at: 3))
    #expect(
      TeammatesOverview.lastMessage(try summary("a", thread: thread("Hi")))
        == .thread(title: "Hi", surface: nil, at: 3))
    #expect(
      TeammatesOverview.lastMessage(try summary("a", thread: thread("Follow these", last: "Following #details now")))
        == .thread(title: "Following #details now", surface: nil, at: 3))
    #expect(TeammatesOverview.lastMessage(try summary("a", tagline: "Sorts issues")) == .hidden)
    #expect(TeammatesOverview.lastMessage(try summary("a")) == .noConversations)
  }

  @Test("the footer counts duties and says when the next scheduled one runs")
  func footer() throws {
    let next = nowMs + 3_600_000
    let automations = [
      try automation("s", teammate: "a", next: next),
      try automation("later", teammate: "a", next: next + 3_600_000),
      try automation("off", teammate: "a", enabled: false, next: next - 60_000),
      try automation("t", teammate: "b", kind: "signal"),
    ]
    let clock = Labels.clockTime(next, now: now)
    #expect(TeammatesOverview.footer(try summary("a", duties: 3), automations: automations, now: now) == "3 duties · next \(clock)")
    #expect(TeammatesOverview.footer(try summary("b", duties: 1), automations: automations, now: now) == "1 duty · on a trigger")
    #expect(TeammatesOverview.footer(try summary("c"), automations: automations, now: now) == "No duties")
    #expect(
      TeammatesOverview.footer(try summary("a", enabled: false, duties: 3), automations: automations, now: now)
        == "3 duties · paused")
  }

  @Test("the Now strip counts working and unread teammates and the next duty of an active one")
  func nowStrip() throws {
    let summaries = [
      try summary("w", working: true), try summary("r", unread: true), try summary("r2", unread: true),
      try summary("p", enabled: false),
    ]
    let automations = [
      try automation("paused-duty", teammate: "p", next: nowMs + 60_000),
      try automation("duty", teammate: "r", next: nowMs + 7_200_000),
      try automation("background", next: nowMs + 30_000),
    ]
    let strip = TeammatesOverview.now(summaries, automations: automations)
    #expect(strip.working == ["w"])
    #expect(strip.reports == 2)
    #expect(strip.nextDutyAt == nowMs + 7_200_000)
    #expect(strip.parts == [.working, .reports, .upcoming])
    #expect(strip.label(.working) == "1 working now")
    #expect(strip.label(.reports) == "2 new reports")
    #expect(strip.label(.upcoming, now: now) == "next duty \(Labels.clockTime(nowMs + 7_200_000, now: now))")
  }

  @Test("nothing working, unread or scheduled hides the Now strip")
  func quiet() throws {
    let strip = TeammatesOverview.now(
      [try summary("a", tagline: "x", duties: 1)], automations: [try automation("t", teammate: "a", kind: "signal")])
    #expect(strip.isEmpty)
    #expect(strip.parts.isEmpty)
  }

  @Test("background automations leave duties out and put the soonest next run first")
  func background() throws {
    let automations = [
      try automation("manual", kind: "manual"),
      try automation("duty", teammate: "a", next: nowMs + 1),
      try automation("tomorrow", next: nowMs + 86_400_000),
      try automation("soon", next: nowMs + 60_000),
      try automation("paused", enabled: false, next: nowMs + 10),
    ]
    #expect(TeammatesOverview.background(automations).map(\.id) == ["soon", "tomorrow", "manual", "paused"])
  }
}
