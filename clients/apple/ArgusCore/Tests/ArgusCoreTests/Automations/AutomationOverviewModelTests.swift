import ArgusKit
import Foundation
import Testing

@testable import ArgusCore

struct AutomationOverviewModelTests {
  private static let now = Date(timeIntervalSince1970: 1_800_000_000)
  private static var nowMs: Double { now.timeIntervalSince1970 * 1000 }

  private static func run(_ id: String, _ status: String, minutesAgo: Double, extra: String = "") throws
    -> RemoteAutomationRun
  {
    let started = nowMs - minutesAgo * 60_000
    let finished = status == "running" ? "" : #","finished_at":\#(started + 120_000)"#
    let json =
      #"{"id":"\#(id)","automation_id":"a1","automation_name":"A","is_quick":false,"status":"\#(status)","#
      + #""trigger_reason":"manual","started_at":\#(started),"unread_report":false\#(finished)\#(extra)}"#
    return try ProtocolCodec.decoder.decode(RemoteAutomationRun.self, from: Data(json.utf8))
  }

  private static func automation(enabled: Bool = true, next: Double? = nil) throws -> RemoteAutomation {
    let nextJSON = next.map { #","next_run_at":\#($0)"# } ?? ""
    let json =
      #"{"id":"a1","name":"A","description":"","enabled":\#(enabled),"trigger_kind":"schedule","#
      + #""projects":[],"running":false\#(nextJSON)}"#
    return try ProtocolCodec.decoder.decode(RemoteAutomation.self, from: Data(json.utf8))
  }

  @Test func sentenceLinksEachSettingToItsPage() {
    var detail = RemoteAutomationDetail(name: "Triage", playbook: "p")
    detail.triggerKind = .schedule
    detail.cron = "0 9 * * 1-5"
    detail.repoRoots = ["/w/Argus", "/w/conductor"]
    detail.sourceIds = ["github"]
    detail.autonomy = .propose
    let sentence = AutomationSentence(detail, sourceLabel: { _ in "GitHub issues" })
    #expect(
      sentence.text == "At 9:00 on weekdays, in Argus and conductor, reads GitHub issues and proposes what's worth doing.")
    #expect(sentence.parts.compactMap(\.page) == [.schedule, .scope, .scope, .behaviour])
    #expect(
      AutomationSentence(detail, tense: .firstRun, sourceLabel: { _ in "GitHub issues" }).text
        == "Its first run will read GitHub issues in Argus and conductor and propose what's worth doing.")
  }

  @Test func signalTriggersReadAsWhenClauses() {
    var detail = RemoteAutomationDetail(triggerKind: .signal, signal: .init(on: [.assigned]))
    detail.repoRoots = []
    #expect(AutomationSentence.runsWhen(detail) == "Runs when an issue is assigned to you")
    #expect(AutomationSentence.waitFor(detail) == "or wait until an issue is assigned to you")
    #expect(AutomationSentence(detail).text.hasPrefix("When an issue is assigned to you, with no project, follows its playbook"))
  }

  @Test func dailySignalTriggersReadAsATimeAfterFollowedEvents() {
    let detail = RemoteAutomationDetail(
      triggerKind: .signal, signal: .init(on: [.threadReply, .prComment], fire: .daily, dailyAt: "09:00"))
    #expect(
      AutomationSentence.trigger(detail)
        == "At 9:00 every day, after a followed thread gets a reply or a followed pull request gets a comment")
    #expect(AutomationSentence.waitFor(detail) == "or wait for its first scheduled run")
  }

  @Test(arguments: [
    ("*/15 * * * *", "Every 15 minutes"), ("0 9 * * *", "At 9:00 every day"), ("30 14 * * 1", "At 14:30 on Mondays"),
    ("0 8 3 * *", "At 8:00 on the 3rd of each month"),
  ])
  func cronReadsAsAPhrase(cron: String, phrase: String) {
    #expect(AutomationSentence.cronPhrase(cron, timezone: nil) == phrase)
  }

  @Test func statusLinePrefersRunningThenPausedThenFailed() throws {
    let failed = try Self.run("f", "failed", minutesAgo: 60, extra: #","error":"Out of credits\nmore""#)
    let running = try Self.run("r", "running", minutesAgo: 3)
    let on = try Self.automation(next: Self.nowMs + 3_600_000)
    #expect(AutomationStatusLine(automation: on, detail: nil, runs: [failed, running], now: Self.now).text == "Running now · 3m")
    #expect(
      AutomationStatusLine(automation: try Self.automation(enabled: false), detail: nil, runs: [failed], now: Self.now)
        .action == .turnOn)
    let line = AutomationStatusLine(automation: on, detail: nil, runs: [failed], now: Self.now)
    #expect(line.text == "Last run failed: Out of credits")
    #expect(line.action == .openRun(runId: "f"))
    #expect(AutomationStatusLine(automation: on, detail: nil, runs: [], now: Self.now).text.hasPrefix("Next run today at"))
  }

  @Test func stripKeepsTheLastThirtyOldestFirst() throws {
    var runs = try (0..<32).map { try Self.run("r\($0)", "succeeded", minutesAgo: Double($0 + 1) * 60, extra: #","cost_usd":0.5"#) }
    runs.append(try Self.run("s", "skipped", minutesAgo: 0.5))
    let strip = RunStrip(runs: runs, now: Self.now)
    #expect(strip.bars.count == 30)
    #expect(strip.bars.last?.id == "s")
    #expect(strip.summary == "29 succeeded · 1 skipped · $14.50")
  }

  @Test func outcomeReadsTheReportOrTheReason() throws {
    let skipped = try Self.run(
      "s", "skipped", minutesAgo: 1, extra: #","error":"Skipped — the precheck exited with code 1.\nNo issues""#)
    #expect(RunOutcome.text(skipped) == "Skipped: the precheck exited with code 1.")
    let done = try Self.run("d", "succeeded", minutesAgo: 1, extra: #","report_preview":"3 proposals""#)
    #expect(RunOutcome.text(done) == "3 proposals")
  }

  @Test func oldSegmentsStillParse() {
    #expect(AutomationSection(segment: "model") == .behaviour)
    #expect(AutomationSection(segment: "nope") == nil)
  }
}
