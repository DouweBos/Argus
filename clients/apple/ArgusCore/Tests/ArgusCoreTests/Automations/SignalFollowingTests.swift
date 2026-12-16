import ArgusKit
import Foundation
import Testing

@testable import ArgusCore

struct SignalFollowingTests {
  private var calendar: Calendar {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = TimeZone(identifier: "Europe/Amsterdam")!
    return calendar
  }

  /// 15 Dec 2026, 10:00 in Amsterdam.
  private var now: Date { calendar.date(from: DateComponents(year: 2026, month: 12, day: 15, hour: 10))! }

  private func ms(days: Double) -> Double { (now.timeIntervalSince1970 + days * 86_400) * 1000 }

  private func follow(
    _ id: String, _ kind: RemoteSignalFollow.Kind = .slackThread, parent: String? = nil, added: Double = 0,
    ends: Double? = 14, ended: Bool = false, terms: [String] = []
  ) -> RemoteSignalFollow {
    RemoteSignalFollow(
      id: id, kind: kind, url: "https://example.com/\(id)", title: id, reason: "feedback on checkout",
      featureTerms: terms, parentId: parent, via: parent == nil ? nil : "#1234", addedAt: ms(days: added),
      endsAt: ends.map { ms(days: $0) }, endedAt: ended ? ms(days: -1) : nil)
  }

  @Test func groupsActiveAndEndedWithDerivedItemsUnderTheirParent() {
    let groups = SignalFollowList.groups(
      [
        follow("old-thread", added: -5),
        follow("pr", .pullRequest, added: -1, terms: ["one-tap checkout"]),
        follow("project", .linearProject, parent: "pr", added: -0.5),
        follow("issue", .linearIssue, parent: "pr", added: -0.9),
        follow("gone", ended: true),
      ], now: now, calendar: calendar)
    #expect(groups.active.map(\.id) == ["pr", "issue", "project", "old-thread"])
    #expect(groups.active.map(\.derived) == [false, true, true, false])
    #expect(groups.ended.map(\.id) == ["gone"])
    #expect(groups.ended.first?.ended == true)
    #expect(groups.active[0].subtitle == "feedback on checkout · one-tap checkout · until 29 Dec")
    #expect(groups.active[1].subtitle == "via #1234 · until 29 Dec")
  }

  @Test func saysWhenItEnds() {
    #expect(SignalFollowList.endLabel(follow("a", ends: 1), now: now, calendar: calendar) == "ends tomorrow")
    #expect(SignalFollowList.isEndingSoon(follow("a", ends: 1), now: now, calendar: calendar))
    #expect(SignalFollowList.endLabel(follow("a", ends: 0.2), now: now, calendar: calendar) == "ends today")
    #expect(!SignalFollowList.isEndingSoon(follow("a", ends: 3), now: now, calendar: calendar))
    #expect(SignalFollowList.endLabel(follow("a", ends: nil), now: now, calendar: calendar) == "no end")
    #expect(!SignalFollowList.isEndingSoon(follow("a", ends: nil), now: now, calendar: calendar))
    #expect(SignalFollowList.endLabel(follow("a", ended: true), now: now, calendar: calendar) == "ended 14 Dec")
    // Past its end but not yet swept by the host still reads as ended.
    #expect(SignalFollowList.isEnded(follow("a", ends: -0.1), now: now))
  }

  @Test func extendsFromTheLaterOfItsEndAndNow() {
    let options = SignalFollowList.extensions(follow("a", ends: 1), now: now, calendar: calendar)
    #expect(options.map(\.label) == ["1 week", "2 weeks", "1 month", "No end"])
    #expect(options[0].endsAt == ms(days: 8))
    #expect(options[3].endsAt == nil)
    let ended = SignalFollowList.extensions(follow("a", ended: true), now: now, calendar: calendar)
    #expect(ended[1].endsAt == ms(days: 14))
  }

  @Test func offersCatchUpOnActiveRows() {
    let groups = SignalFollowList.groups(
      [follow("thread"), follow("pr", .pullRequest), follow("issue", .linearIssue, parent: "pr"), follow("gone", ended: true)],
      now: now, calendar: calendar)
    #expect(groups.active.allSatisfy { SignalFollowList.offersCatchUp($0, control: true) })
    #expect(!groups.active.contains { SignalFollowList.offersCatchUp($0, control: false) })
    #expect(!groups.ended.contains { SignalFollowList.offersCatchUp($0, control: true) })
  }

  @Test func emptyMessageNamesTheTeammate() {
    #expect(
      SignalFollowList.emptyMessage(handle: "@feedback")
        == "Send @feedback a Slack thread, a channel or a pull request to follow.")
    #expect(SignalFollowList.emptyMessage(handle: nil).hasPrefix("Add a Slack thread"))
  }

  @Test func opensPullRequestsAndIssuesInArgus() {
    var pr = follow("pr", .pullRequest)
    pr.ref = .init(repo: "acme/shop", number: 1234)
    #expect(SignalFollowList.route(for: pr) == .pullRequest(repo: "acme/shop", number: 1234))
    var issue = follow("i", .linearIssue)
    issue.ref = .init(identifier: "SHOP-88")
    #expect(SignalFollowList.route(for: issue) == .issues(issue: "SHOP-88"))
    #expect(SignalFollowList.route(for: follow("thread")) == nil)
  }

  @Test func pickerKeepsFollowEventsItDoesNotListAmongProjectEvents() {
    let on: [RemoteSignalEvent] = [.ciFailed, .threadReply, .prComment, RemoteSignalEvent(rawValue: "deploy_failed")]
    let options = SignalEventPicker.options(picked: on)
    #expect(options == RemoteSignalEvent.all + [RemoteSignalEvent(rawValue: "deploy_failed")])
    #expect(!options.contains(.threadReply))
    // Switching a project event leaves the follow kinds and unknown kinds alone.
    let next = SignalEventPicker.toggled(on, .ciFailed, isOn: false)
    #expect(next == [.threadReply, .prComment, RemoteSignalEvent(rawValue: "deploy_failed")])
    #expect(SignalEventPicker.toggled(next, .issueComment, isOn: true).last == .issueComment)
    #expect(RemoteSignalEvent.followEvents.map(\.label).contains("Mentions a feature"))
  }

  @Test func dailyRunsDefaultToNine() throws {
    var signal = RemoteAutomationSignal()
    signal.setFire(.daily)
    #expect(signal.dailyAt == "09:00")
    signal.dailyAt = "07:30"
    signal.setFire(.each)
    signal.setFire(.daily)
    #expect(signal.dailyAt == "07:30")
    let date = DailyTime.date("18:45", timezone: "Europe/Amsterdam")
    #expect(DailyTime.string(date, timezone: "Europe/Amsterdam") == "18:45")
    #expect(!DailyTime.isValid("25:00"))

    let decoded = try ProtocolCodec.decoder.decode(
      RemoteAutomationSignal.self,
      from: Data(#"{"on":["thread_reply"],"labels":[],"fire":"daily","max_runs_per_hour":4,"daily_at":"09:00"}"#.utf8))
    #expect(decoded.fire == .daily)
    #expect(decoded.dailyAt == "09:00")
  }

  @Test func aFollowChangeKeepsUnsavedEditsAndTurnsItsEventOn() {
    let saved = RemoteAutomationDetail(
      id: "a", name: "Watch", triggerKind: .signal, signal: .init(on: [.ciFailed]), follows: [])
    var fresh = saved
    fresh.follows = [follow("thread")]
    fresh.signal?.on = [.ciFailed, .threadReply]

    #expect(saved.withFollows(from: fresh, saved: saved) == fresh)

    var draft = saved
    draft.name = "Watch checkout"
    let next = draft.withFollows(from: fresh, saved: saved)
    #expect(next.name == "Watch checkout")
    #expect(next.follows?.map(\.id) == ["thread"])
    #expect(next.signal?.on == [.ciFailed, .threadReply])
  }
}
